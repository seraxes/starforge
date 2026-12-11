/**
 * Settings → Modules row planner (M3).
 *
 * Pure: last ModulesCheckResult + installed Core version + allowlist +
 * installed pack versions → one action per row. Does not download, does not
 * write starforge.modules.json, does not run modules:sync.
 *
 * Core is not a catalog id. Update when stable coreVersion is newer than the
 * installed Core; same version or empty coreVersion → none. Never install,
 * never remove. No action updates Core and a pack together.
 *
 * Pack rows: install | update | remove | none. Install is one id. Hard
 * `requires` that are not already installed block Install and Update
 * (`missingRequires`). Optional requires do not. Remove of a particle drops
 * that id only; the parent
 * package is named for modules:sync only when no remaining allowlisted id
 * still uses it. Locked ids, unpackaged ids, and ids still required by another
 * allowlisted id have no Remove.
 */

import {
  requiresEdges,
  transitiveRequires,
  type RequiresNode,
} from '@/core/modules/requires-graph'

import type { ModuleCatalogRow } from './catalog-row'
import type { ModulesCheckResult } from './check-result'

export const CORE_PACKAGE_NAME = '@seraxes/core' as const

export type ModulesCoreRowPlan = {
  kind: 'core'
  packageName: typeof CORE_PACKAGE_NAME
  action: 'update' | 'none'
  /** Core never has Remove. */
  canRemove: false
  installedVersion: string
  stableVersion: string
}

export type ModulesInstallPlan = {
  /** The clicked id only. Hard requires must already be installed. */
  ids: string[]
}

export type ModulesRemovePlan = {
  id: string
  /**
   * `@seraxes/module-*` for modules:sync to drop after this id leaves the
   * allowlist. Null when a sibling / parent id still uses the package, or
   * when the id has no package.
   */
  packageToRemove: string | null
}

export type ModulesPackRowPlan = {
  kind: 'pack'
  id: string
  action: 'install' | 'update' | 'remove' | 'none'
  locked: boolean
  catalogVersion: string
  installedVersion: string | null
  package: string
  parentPackage: string
  /** Set when action is install and every hard require is already installed. */
  install: ModulesInstallPlan | null
  /**
   * Hard `requires` (transitive) that are not on the allowlist.
   * Install and Update stay closed until these are installed.
   * Optional requires are not listed.
   */
  missingRequires: string[]
  /** Set when Remove is offered (alone or with update). */
  remove: ModulesRemovePlan | null
}

export type ModulesRowsPlan = {
  core: ModulesCoreRowPlan
  /** Catalog rows in catalog order (Core is separate, first on the page). */
  rows: ModulesPackRowPlan[]
  /** Always false — Core and a pack never share one action. */
  updatesCoreAndPackTogether: false
  /** One click is one row; more than one id is refused at apply time. */
  maxIdsPerClick: 1
}

export type PlanModulesRowsInput = {
  check: ModulesCheckResult
  installedCoreVersion: string
  allowlist: readonly string[]
  /**
   * Installed version keyed by npm package name (`@seraxes/module-*`).
   * Particles resolve through `package` or `parentPackage`.
   */
  installedPackVersions: Readonly<Record<string, string>>
}

/** npm package name this catalog id uses, or empty when unpackaged. */
export function packageNameForCatalogRow(row: ModuleCatalogRow): string {
  const own = row.package.trim()
  if (own) return own
  return row.parentPackage.trim()
}

/**
 * True when `candidate` is a strictly newer dotted version than `current`.
 * Empty candidate is never newer. Empty current treats any non-empty candidate
 * as newer.
 */
export function isVersionNewer(candidate: string, current: string): boolean {
  const left = candidate.trim()
  const right = current.trim()
  if (!left) return false
  if (!right) return true
  const pa = left.split('.').map((part) => Number.parseInt(part, 10))
  const pb = right.split('.').map((part) => Number.parseInt(part, 10))
  const n = Math.max(pa.length, pb.length)
  for (let i = 0; i < n; i++) {
    const a = Number.isFinite(pa[i]) ? (pa[i] as number) : 0
    const b = Number.isFinite(pb[i]) ? (pb[i] as number) : 0
    if (a > b) return true
    if (a < b) return false
  }
  return false
}

function catalogAsRequiresNodes(
  catalog: readonly ModuleCatalogRow[],
): RequiresNode[] {
  return catalog.map((row) => ({
    id: row.id,
    requires: row.requires,
  }))
}

function isRequiredByOtherAllowlisted(
  id: string,
  allowlist: ReadonlySet<string>,
  edges: Map<string, readonly string[]>,
): boolean {
  for (const other of allowlist) {
    if (other === id) continue
    if (transitiveRequires(other, edges).includes(id)) return true
  }
  return false
}

function planRemoveForId(input: {
  id: string
  packageName: string
  allowlist: ReadonlySet<string>
  catalogById: Map<string, ModuleCatalogRow>
}): ModulesRemovePlan {
  if (!input.packageName) {
    return { id: input.id, packageToRemove: null }
  }
  const remaining = new Set(input.allowlist)
  remaining.delete(input.id)
  for (const otherId of remaining) {
    const other = input.catalogById.get(otherId)
    if (!other) continue
    if (packageNameForCatalogRow(other) === input.packageName) {
      return { id: input.id, packageToRemove: null }
    }
  }
  return { id: input.id, packageToRemove: input.packageName }
}

function planPackRow(input: {
  row: ModuleCatalogRow
  allowlist: ReadonlySet<string>
  installedPackVersions: Readonly<Record<string, string>>
  edges: Map<string, readonly string[]>
  catalogById: Map<string, ModuleCatalogRow>
}): ModulesPackRowPlan {
  const { row } = input
  const packageName = packageNameForCatalogRow(row)
  const installedVersion = packageName
    ? (input.installedPackVersions[packageName] ?? null)
    : null
  const missingRequires = transitiveRequires(row.id, input.edges)
    .filter((dep) => !input.allowlist.has(dep))
    .sort()
  const base: Omit<ModulesPackRowPlan, 'action' | 'install' | 'remove'> = {
    kind: 'pack',
    id: row.id,
    locked: row.locked,
    catalogVersion: row.version,
    installedVersion,
    package: row.package,
    parentPackage: row.parentPackage,
    missingRequires,
  }

  // Locked, or not packaged yet → no action.
  if (row.locked || !packageName) {
    return { ...base, action: 'none', install: null, remove: null }
  }

  const onAllowlist = input.allowlist.has(row.id)

  if (!onAllowlist) {
    if (missingRequires.length) {
      return {
        ...base,
        action: 'install',
        install: null,
        remove: null,
      }
    }
    return {
      ...base,
      action: 'install',
      install: { ids: [row.id] },
      remove: null,
    }
  }

  const required = isRequiredByOtherAllowlisted(
    row.id,
    input.allowlist,
    input.edges,
  )
  const removePlan = required
    ? null
    : planRemoveForId({
        id: row.id,
        packageName,
        allowlist: input.allowlist,
        catalogById: input.catalogById,
      })

  const catalogNewer = isVersionNewer(row.version, installedVersion ?? '')

  if (catalogNewer) {
    return {
      ...base,
      action: 'update',
      install: null,
      remove: removePlan,
    }
  }

  if (removePlan) {
    return {
      ...base,
      action: 'remove',
      install: null,
      remove: removePlan,
    }
  }

  return { ...base, action: 'none', install: null, remove: null }
}

function planCoreRow(input: {
  stableVersion: string
  installedCoreVersion: string
}): ModulesCoreRowPlan {
  const stableVersion = input.stableVersion.trim()
  const installedVersion = input.installedCoreVersion.trim()
  const action =
    stableVersion && isVersionNewer(stableVersion, installedVersion)
      ? 'update'
      : 'none'
  return {
    kind: 'core',
    packageName: CORE_PACKAGE_NAME,
    action,
    canRemove: false,
    installedVersion,
    stableVersion,
  }
}

/**
 * Plan Core + every catalog row. Pure — no I/O.
 */
export function planModulesRows(input: PlanModulesRowsInput): ModulesRowsPlan {
  const catalog = input.check.catalog
  const allowlist = new Set(input.allowlist)
  const nodes = catalogAsRequiresNodes(catalog)
  const edges = requiresEdges(nodes)
  const catalogById = new Map(catalog.map((row) => [row.id, row]))

  const core = planCoreRow({
    stableVersion: input.check.coreVersion,
    installedCoreVersion: input.installedCoreVersion,
  })

  const rows = catalog.map((row) =>
    planPackRow({
      row,
      allowlist,
      installedPackVersions: input.installedPackVersions,
      edges,
      catalogById,
    }),
  )

  return {
    core,
    rows,
    updatesCoreAndPackTogether: false,
    maxIdsPerClick: 1,
  }
}

/**
 * Apply accepts exactly one id. More than one (or zero) is refused.
 */
export function refuseMultiIdModulesClick(ids: readonly string[]): boolean {
  return ids.length !== 1
}

/**
 * A pack row may join one shared Install/Update pass.
 * An install with missing hard deps may join only when each of those deps is
 * also an install row (the admin can check them in the same pass).
 * Core is never a pack row.
 */
export function packRowJoinsPass(
  row: {
    id: string
    action: string
    locked: boolean
    catalogVersion: string
    installedVersion: string | null
    missingRequires: readonly string[]
  },
  rows: readonly { id: string; action: string; locked: boolean }[],
): boolean {
  if (row.locked || row.id === 'core') return false
  if (row.action === 'update') {
    return (
      row.missingRequires.length === 0 &&
      isVersionNewer(row.catalogVersion, row.installedVersion ?? '')
    )
  }
  if (row.action !== 'install') return false
  return row.missingRequires.every((dep) =>
    rows.some(
      (other) =>
        other.id === dep && other.action === 'install' && !other.locked,
    ),
  )
}

export type ExpandModulesInstallAllResult = {
  /** Deps before dependents; empty when nothing left to install. */
  ids: string[]
  /** Set when a hard require cannot join this install pass. */
  refusedDetail?: string
}

function catalogRowBelongsToPackage(
  row: ModuleCatalogRow,
  familyPackage: string,
): boolean {
  if (!familyPackage) return false
  const own = packageNameForCatalogRow(row)
  if (own === familyPackage) return true
  if (row.package.trim() === familyPackage) return true
  if (row.parentPackage.trim() === familyPackage) return true
  return false
}

function orderInstallAllIds(
  ids: readonly string[],
  edges: Map<string, readonly string[]>,
): { ok: true; ordered: string[] } | { ok: false; detail: string } {
  const selected = new Set(ids)
  const indegree = new Map<string, number>()
  const children = new Map<string, string[]>()
  for (const id of ids) {
    indegree.set(id, 0)
    children.set(id, [])
  }
  for (const id of ids) {
    for (const dep of transitiveRequires(id, edges)) {
      if (!selected.has(dep)) continue
      indegree.set(id, (indegree.get(id) ?? 0) + 1)
      children.get(dep)?.push(id)
    }
  }
  const queue = ids.filter((id) => (indegree.get(id) ?? 0) === 0)
  const ordered: string[] = []
  while (queue.length) {
    queue.sort((a, b) => a.localeCompare(b))
    const id = queue.shift()
    if (!id) break
    ordered.push(id)
    for (const child of children.get(id) ?? []) {
      const next = (indegree.get(child) ?? 1) - 1
      indegree.set(child, next)
      if (next === 0) queue.push(child)
    }
  }
  if (ordered.length !== ids.length) {
    return {
      ok: false,
      detail: 'Selected modules depend on each other in a cycle.',
    }
  }
  return { ok: true, ordered }
}

/**
 * Ids for Install all on a pack row: the pack (if still installable), related
 * particles that share its npm package / parentPackage, and unmet hard
 * requires that can install in the same pass. Empty when nothing remains.
 */
export function expandModulesInstallAllIds(input: {
  rootId: string
  catalog: readonly ModuleCatalogRow[]
  rows: readonly ModulesPackRowPlan[]
}): ExpandModulesInstallAllResult {
  const rootId = input.rootId.trim()
  if (!rootId || rootId === 'core') return { ids: [] }

  const catalogById = new Map(input.catalog.map((row) => [row.id, row]))
  const planById = new Map(input.rows.map((row) => [row.id, row]))
  const rootCatalog = catalogById.get(rootId)
  if (!rootCatalog) return { ids: [] }

  const familyPackage = packageNameForCatalogRow(rootCatalog)
  if (!familyPackage) return { ids: [] }

  const edges = requiresEdges(
    input.catalog.map((row) => ({ id: row.id, requires: row.requires })),
  )

  const canInstall = (id: string): boolean => {
    const plan = planById.get(id)
    const cat = catalogById.get(id)
    if (!plan || !cat) return false
    if (plan.locked || id === 'core') return false
    if (plan.action !== 'install') return false
    return Boolean(packageNameForCatalogRow(cat))
  }

  const selected = new Set<string>()
  for (const cat of input.catalog) {
    if (!catalogRowBelongsToPackage(cat, familyPackage)) continue
    if (canInstall(cat.id)) selected.add(cat.id)
  }

  const queue = [...selected]
  while (queue.length) {
    const id = queue.shift()
    if (!id) break
    const plan = planById.get(id)
    if (!plan) continue
    for (const dep of plan.missingRequires) {
      if (selected.has(dep)) continue
      if (canInstall(dep)) {
        selected.add(dep)
        queue.push(dep)
        continue
      }
      const label = catalogById.get(dep)?.label?.trim() || dep
      const rootLabel = rootCatalog.label.trim() || rootId
      return {
        ids: [],
        refusedDetail: `${rootLabel} needs ${label} installed first.`,
      }
    }
  }

  if (!selected.size) return { ids: [] }

  for (const id of selected) {
    const plan = planById.get(id)
    if (!plan) continue
    const unmet = plan.missingRequires.filter((dep) => !selected.has(dep))
    if (unmet.length) {
      const names = unmet
        .map((dep) => catalogById.get(dep)?.label?.trim() || dep)
        .join(', ')
      const rootLabel = rootCatalog.label.trim() || rootId
      return {
        ids: [],
        refusedDetail: `${rootLabel} needs ${names} installed first.`,
      }
    }
  }

  const ordered = orderInstallAllIds([...selected], edges)
  if (!ordered.ok) return { ids: [], refusedDetail: ordered.detail }
  return { ids: ordered.ordered }
}
