/**
 * Settings → Modules pack apply planner (M5).
 *
 * Pure: one id + M3 row plan → allowlist mutation + ordered steps.
 * Does not talk to the host socket, does not call systemctl, does not
 * drop sf_* tables, does not seed, does not create a second owner.
 *
 * Pack steps after a successful allowlist write:
 * modules:sync → db:migrate → build → restart.
 * Module source stays whatever the instance already uses (registry / file:).
 */

import type { ModuleCatalogRow } from './catalog-row'
import type { ModulesCheckResult } from './check-result'
import {
  CONSENT_REGISTRY_PACKAGE,
  isRegistryPackageName,
  isRegistryPinnedVersion,
} from './registry-pin'
import {
  packageNameForCatalogRow,
  planModulesRows,
  refuseMultiIdModulesClick,
  type PlanModulesRowsInput,
} from './row-plan'

/** Matches installer `SYSTEMD_UNIT_NAME` — keep in sync with install-service. */
export const MODULES_APPLY_SERVICE_UNIT = 'starforge.service' as const

export type ModulesApplyAction = 'install' | 'update' | 'remove'

export type ModulesApplyRegistryPackage = {
  name: string
  version: string
  localPath: string
}

export type ModulesApplyAllowlistFile = {
  $comment?: string
  flavor?: string
  hero?: string
  modules?: string[]
  presets?: Record<string, string[] | unknown>
  registryPackages?: Record<string, ModulesApplyRegistryPackage>
  [key: string]: unknown
}

export type ModulesApplyStepPhase =
  | 'modules-sync'
  | 'db-migrate'
  | 'build'
  | 'restart'

export type ModulesApplyStep = {
  phase: ModulesApplyStepPhase
  kind: string
  args: string[]
}

export type ModulesApplyPlanOk = {
  ok: true
  action: ModulesApplyAction
  id: string
  /** Next starforge.modules.json body. */
  nextAllowlist: ModulesApplyAllowlistFile
  /** Always true on success — caller must write before running steps. */
  writesAllowlist: true
  /**
   * Package name for modules:sync to drop after remove, or null when a
   * sibling / parent still uses it.
   */
  packageToRemove: string | null
  steps: ModulesApplyStep[]
  runsSeed: false
  createsOwner: false
  dropsSfTables: false
  detail: string
}

export type ModulesApplyPlanFail = {
  ok: false
  action: ModulesApplyAction
  id: string
  writesAllowlist: false
  packageToRemove: null
  steps: []
  runsSeed: false
  createsOwner: false
  dropsSfTables: false
  detail: string
}

export type ModulesApplyPlan = ModulesApplyPlanOk | ModulesApplyPlanFail

export type PlanModulesApplyInput = {
  action: ModulesApplyAction
  id: string
  check: ModulesCheckResult
  installedCoreVersion: string
  allowlistIds: readonly string[]
  installedPackVersions: Readonly<Record<string, string>>
  allowlistFile: ModulesApplyAllowlistFile
  serviceUnit?: string
}

function uniqSorted(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  )
}

function asIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const row of raw) {
    if (typeof row === 'string' && row.trim()) out.push(row.trim())
  }
  return out
}

/** Active allowlist ids from flavor/presets or modules[]. */
export function resolveAllowlistIdsFromFile(
  file: ModulesApplyAllowlistFile,
): string[] {
  const flavor =
    typeof file.flavor === 'string' && file.flavor.trim()
      ? file.flavor.trim()
      : 'core'
  const preset = file.presets?.[flavor]
  const fromPreset = asIdList(preset)
  if (fromPreset.length) return uniqSorted(fromPreset)
  return uniqSorted(asIdList(file.modules))
}

function localPathForPackageName(packageName: string): string {
  const bare = packageName.replace(/^@seraxes\//, '')
  return `packages/${bare}`
}

function registryKeyForRow(
  row: ModuleCatalogRow,
  registry: Readonly<Record<string, ModulesApplyRegistryPackage>>,
): string | null {
  if (row.package.trim() && registry[row.id]) return row.id
  if (row.package.trim()) return row.id
  const parent = row.parentPackage.trim()
  if (!parent) return null
  for (const [id, spec] of Object.entries(registry)) {
    if (spec.name === parent) return id
  }
  return null
}

function withCustomAllowlistIds(
  file: ModulesApplyAllowlistFile,
  ids: readonly string[],
): ModulesApplyAllowlistFile {
  const nextIds = uniqSorted(ids)
  const presets: Record<string, string[] | unknown> = {
    ...(file.presets && typeof file.presets === 'object' ? file.presets : {}),
    custom: nextIds,
  }
  return {
    ...file,
    flavor: 'custom',
    presets,
    modules: nextIds,
  }
}

function ensureRegistryPackage(
  file: ModulesApplyAllowlistFile,
  row: ModuleCatalogRow,
): ModulesApplyAllowlistFile {
  const packageName = row.package.trim()
  if (!packageName) return file
  const registry = {
    ...(file.registryPackages && typeof file.registryPackages === 'object'
      ? file.registryPackages
      : {}),
  }
  const existing = registry[row.id]
  registry[row.id] = {
    name: packageName,
    version: row.version.trim() || existing?.version || '0.0.0',
    localPath:
      existing?.localPath?.trim() || localPathForPackageName(packageName),
  }
  return { ...file, registryPackages: registry }
}

function bumpRegistryVersion(
  file: ModulesApplyAllowlistFile,
  row: ModuleCatalogRow,
): ModulesApplyAllowlistFile {
  const registry = {
    ...(file.registryPackages && typeof file.registryPackages === 'object'
      ? file.registryPackages
      : {}),
  }
  const key = registryKeyForRow(row, registry)
  const packageName = packageNameForCatalogRow(row)
  if (!packageName) return file

  if (key && registry[key]) {
    registry[key] = {
      ...registry[key],
      version: row.version.trim() || registry[key].version,
    }
    return { ...file, registryPackages: registry }
  }

  if (row.package.trim()) {
    return ensureRegistryPackage(file, row)
  }

  // Particle: bump the parent package row by name.
  for (const [id, spec] of Object.entries(registry)) {
    if (spec.name === packageName) {
      registry[id] = {
        ...spec,
        version: row.version.trim() || spec.version,
      }
      return { ...file, registryPackages: registry }
    }
  }
  return file
}

/**
 * Name + version that Install would record for this catalog row, or null
 * when the row has no own package (particle / unpackaged).
 */
function installRecordPin(
  row: ModuleCatalogRow,
): { name: string; version: string } | null {
  const name = row.package.trim()
  if (!name) return null
  const version = row.version.trim()
  return { name, version }
}

/**
 * Name + version that Update would bump for this catalog row, or null when
 * unpackaged. Particles with an empty package use parentPackage.
 */
function updateRecordPin(
  row: ModuleCatalogRow,
): { name: string; version: string } | null {
  const name = packageNameForCatalogRow(row)
  if (!name) return null
  const version = row.version.trim()
  return { name, version }
}

function refuseBadRecordPin(
  action: ModulesApplyAction,
  id: string,
  pin: { name: string; version: string },
): ModulesApplyPlanFail | null {
  if (!isRegistryPackageName(pin.name)) {
    return fail(
      action,
      id,
      `Refusing ${action}: package name ${pin.name} is not @seraxes/module-*`,
    )
  }
  if (!isRegistryPinnedVersion(pin.version)) {
    return fail(
      action,
      id,
      `Refusing ${action}: version ${pin.version || '(empty)'} is not an exact pin`,
    )
  }
  return null
}

export type ModulesApplyRegistryPin = {
  name: string
  version: string
}

/**
 * Distinct @seraxes/module-* pins that Install / Update would newly write or
 * bump. Skips Consent (ships in core). Used before writeAllowlist for npm view.
 */
export function registryPinsAddedOrBumped(
  previous: ModulesApplyAllowlistFile,
  next: ModulesApplyAllowlistFile,
): ModulesApplyRegistryPin[] {
  const before =
    previous.registryPackages && typeof previous.registryPackages === 'object'
      ? previous.registryPackages
      : {}
  const after =
    next.registryPackages && typeof next.registryPackages === 'object'
      ? next.registryPackages
      : {}
  const out: ModulesApplyRegistryPin[] = []
  const seen = new Set<string>()
  for (const [id, spec] of Object.entries(after)) {
    const name = typeof spec?.name === 'string' ? spec.name.trim() : ''
    const version =
      typeof spec?.version === 'string' ? spec.version.trim() : ''
    if (!name || name === CONSENT_REGISTRY_PACKAGE) continue
    if (!isRegistryPackageName(name) || !isRegistryPinnedVersion(version)) {
      continue
    }
    const prev = before[id]
    const prevName =
      typeof prev?.name === 'string' ? prev.name.trim() : ''
    const prevVersion =
      typeof prev?.version === 'string' ? prev.version.trim() : ''
    if (prevName === name && prevVersion === version) continue
    const key = `${name}@${version}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ name, version })
  }
  return out
}

/**
 * Pack apply steps after allowlist write. Order is fixed.
 */
export function planModulesApplySteps(opts?: {
  serviceUnit?: string
}): ModulesApplyStep[] {
  const unit = opts?.serviceUnit?.trim() || MODULES_APPLY_SERVICE_UNIT
  return [
    {
      phase: 'modules-sync',
      kind: 'npm-run',
      args: ['npm', 'run', 'modules:sync'],
    },
    {
      phase: 'db-migrate',
      kind: 'npm-run',
      args: ['npm', 'run', 'db:migrate'],
    },
    {
      phase: 'build',
      kind: 'npm-run',
      args: ['npm', 'run', 'build'],
    },
    {
      phase: 'restart',
      kind: 'systemctl-restart',
      args: ['systemctl', 'restart', unit],
    },
  ]
}

function fail(
  action: ModulesApplyAction,
  id: string,
  detail: string,
): ModulesApplyPlanFail {
  return {
    ok: false,
    action,
    id,
    writesAllowlist: false,
    packageToRemove: null,
    steps: [],
    runsSeed: false,
    createsOwner: false,
    dropsSfTables: false,
    detail,
  }
}

/**
 * Plan one pack Install / Update / Remove. Refuses when M3 has no matching
 * action, when more than one id is named, or when Remove is blocked.
 */
export function planModulesApply(input: PlanModulesApplyInput): ModulesApplyPlan {
  const id = input.id.trim()
  const action = input.action
  if (!id) return fail(action, id, 'Missing module id.')
  if (refuseMultiIdModulesClick([id])) {
    return fail(action, id, 'Apply accepts exactly one id.')
  }

  const planInput: PlanModulesRowsInput = {
    check: input.check,
    installedCoreVersion: input.installedCoreVersion,
    allowlist: input.allowlistIds,
    installedPackVersions: input.installedPackVersions,
  }
  const rowsPlan = planModulesRows(planInput)
  const row = rowsPlan.rows.find((r) => r.id === id)
  if (!row) {
    return fail(action, id, `Unknown module id: ${id}`)
  }

  const catalogRow = input.check.catalog.find((r) => r.id === id)
  if (!catalogRow) {
    return fail(action, id, `Catalog row missing for ${id}`)
  }

  const steps = planModulesApplySteps({ serviceUnit: input.serviceUnit })
  const currentIds = uniqSorted(
    input.allowlistIds.length
      ? input.allowlistIds
      : resolveAllowlistIdsFromFile(input.allowlistFile),
  )

  if (
    (action === 'install' || action === 'update') &&
    row.missingRequires.length
  ) {
    const names = row.missingRequires
      .map((dep) => input.check.catalog.find((r) => r.id === dep)?.label || dep)
      .join(', ')
    const self = catalogRow.label.trim() || id
    const verb = action === 'update' ? 'Update' : 'Install'
    return fail(
      action,
      id,
      `${verb} ${self} needs ${names} installed first.`,
    )
  }

  if (action === 'install') {
    if (row.action !== 'install' || !row.install) {
      return fail(action, id, `Install is not available for ${id}`)
    }
    for (const addId of row.install.ids) {
      const addRow = input.check.catalog.find((r) => r.id === addId)
      if (!addRow) continue
      const pin = installRecordPin(addRow)
      if (!pin) continue
      const refused = refuseBadRecordPin(action, id, pin)
      if (refused) return refused
    }
    const nextIds = uniqSorted([...currentIds, ...row.install.ids])
    let next = withCustomAllowlistIds(input.allowlistFile, nextIds)
    for (const addId of row.install.ids) {
      const addRow = input.check.catalog.find((r) => r.id === addId)
      if (addRow) next = ensureRegistryPackage(next, addRow)
    }
    return {
      ok: true,
      action,
      id,
      nextAllowlist: next,
      writesAllowlist: true,
      packageToRemove: null,
      steps,
      runsSeed: false,
      createsOwner: false,
      dropsSfTables: false,
      detail: `Install ${id} then sync, migrate, build, restart`,
    }
  }

  if (action === 'update') {
    if (row.action !== 'update') {
      return fail(action, id, `Update is not available for ${id}`)
    }
    if (!currentIds.includes(id)) {
      return fail(action, id, `Update refused — ${id} is not installed`)
    }
    const pin = updateRecordPin(catalogRow)
    if (pin) {
      const refused = refuseBadRecordPin(action, id, pin)
      if (refused) return refused
    }
    const next = bumpRegistryVersion(
      withCustomAllowlistIds(input.allowlistFile, currentIds),
      catalogRow,
    )
    return {
      ok: true,
      action,
      id,
      nextAllowlist: next,
      writesAllowlist: true,
      packageToRemove: null,
      steps,
      runsSeed: false,
      createsOwner: false,
      dropsSfTables: false,
      detail: `Update ${id} package version then sync, migrate, build, restart`,
    }
  }

  // remove
  if (!row.remove) {
    return fail(
      action,
      id,
      `Remove is not available for ${id} (locked, still required, or unpackaged)`,
    )
  }
  if (!currentIds.includes(id)) {
    return fail(action, id, `Remove refused — ${id} is not on the allowlist`)
  }
  const nextIds = currentIds.filter((entry) => entry !== id)
  const next = withCustomAllowlistIds(input.allowlistFile, nextIds)
  return {
    ok: true,
    action,
    id,
    nextAllowlist: next,
    writesAllowlist: true,
    packageToRemove: row.remove.packageToRemove,
    steps,
    runsSeed: false,
    createsOwner: false,
    dropsSfTables: false,
    detail: `Remove ${id} then sync, migrate, build, restart`,
  }
}
