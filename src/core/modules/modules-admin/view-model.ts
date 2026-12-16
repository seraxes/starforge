/**
 * Display rows for Settings → Modules (M4).
 * Joins planModulesRows with catalog label/kind for the list UI.
 */

import type { ModuleCatalogRow } from './catalog-row'
import type {
  ModulesCheckResult,
  ModulesCheckSource,
} from './check-result'
import type {
  ModulesCoreRowPlan,
  ModulesPackRowPlan,
  ModulesRowsPlan,
} from './row-plan'

export type ModulesAdminCoreView = ModulesCoreRowPlan & {
  label: string
  description: string
}

export type ModulesAdminPackView = ModulesPackRowPlan & {
  catalogKind: string
  label: string
  description: string
  /** True when the id is on the allowlist (installed for this instance). */
  installed: boolean
  /** True when the catalog has no package / parent package yet. */
  unpackaged: boolean
  /** Labels for `missingRequires`, catalog order of those ids. */
  missingRequireLabels: string[]
}

export type ModulesAdminView = {
  core: ModulesAdminCoreView
  /**
   * Default-pack modules and Core host particles/atoms — shown nested under
   * the Core row (no Install / Update / Remove of their own).
   */
  coreBundled: ModulesAdminPackView[]
  /** Optional installable packs / particles (not part of Core). */
  rows: ModulesAdminPackView[]
  checkedAt: string
  checkError: string | null
  /** Catalog origin from the last successful check; null when unknown or failed. */
  checkSource: ModulesCheckSource
  /** ISO of last check; empty / epoch means never checked. */
  hasChecked: boolean
}

/**
 * Only the locked default pack nests under Core.
 * An unpackaged optional pack (no npm package yet) stays its own row.
 */
export function isModulesCoreBundledRow(row: ModulesAdminPackView): boolean {
  return row.locked
}

const KIND_LABEL: Record<string, string> = {
  platform: 'Platform',
  product: 'Product',
  particle: 'Particle',
  atom: 'Atom',
}

export function modulesKindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? kind
}

export function buildModulesAdminView(input: {
  plan: ModulesRowsPlan
  check: ModulesCheckResult
  allowlist: readonly string[]
}): ModulesAdminView {
  const allow = new Set(input.allowlist)
  const byId = new Map<string, ModuleCatalogRow>(
    input.check.catalog.map((row) => [row.id, row]),
  )

  const core: ModulesAdminCoreView = {
    ...input.plan.core,
    label: 'Core',
    description:
      'The Starforge host. Update replaces @seraxes/core. The default pack stays inside it.',
  }

  const allRows: ModulesAdminPackView[] = input.plan.rows.map((row) => {
    const cat = byId.get(row.id)
    const packageName = (row.package || row.parentPackage).trim()
    return {
      ...row,
      catalogKind: cat?.kind ?? '',
      label: cat?.label ?? row.id,
      description: cat?.description?.trim() ?? '',
      installed: allow.has(row.id),
      unpackaged: !packageName,
      missingRequireLabels: row.missingRequires.map(
        (dep) => byId.get(dep)?.label?.trim() || dep,
      ),
    }
  })

  const coreBundled = allRows.filter(isModulesCoreBundledRow)
  const rows = allRows.filter((row) => !isModulesCoreBundledRow(row))

  const checkedAt = input.check.checkedAt
  const hasChecked =
    Boolean(checkedAt) &&
    checkedAt !== new Date(0).toISOString() &&
    (input.check.catalog.length > 0 ||
      Boolean(input.check.coreVersion) ||
      Boolean(input.check.error))

  return {
    core,
    coreBundled,
    rows,
    checkedAt,
    checkError: input.check.error,
    checkSource: input.check.source ?? null,
    hasChecked,
  }
}

/** App admin opening Module Manager before any check has been stored. */
export function shouldAutoCheckModules(input: {
  isAppAdmin: boolean
  hasChecked: boolean
}): boolean {
  return input.isAppAdmin && !input.hasChecked
}

/**
 * One sentence for the last-checked line. Prefer the result file.
 * A bare exit code is what the spawn sees when the script logged on stdout.
 */
export function modulesCheckPresentedError(input: {
  spawnError?: string | null
  resultError?: string | null
}): string {
  const fromFile = input.resultError?.trim() ?? ''
  if (fromFile) return fromFile
  const raw = (input.spawnError ?? '')
    .replace(/^FAIL\s+modules-check:\s*/i, '')
    .trim()
  const logged = raw.match(/check failed at \S+:\s*(.+)$/m)
  const fromLog = logged?.[1]?.trim() ?? ''
  if (fromLog) return fromLog
  if (!raw || /^modules:check exited with code /i.test(raw)) {
    return 'Could not refresh the module list.'
  }
  return raw
}
