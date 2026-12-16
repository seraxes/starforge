/**
 * Settings → Modules check result shape (M2) — shared with the CLI and the page.
 */

import path from 'node:path'

import type { ModuleCatalogRow } from './catalog-row'

/**
 * Check result lives in the install tree, which the service user already owns.
 * `.starforge` is not part of the core package, so unpack leaves it in place.
 */
export const MODULES_CHECK_STATE_DIR_NAME = '.starforge'
export const MODULES_CHECK_RESULT_FILE_NAME = 'modules-check-result.json'

export function modulesCheckResultPath(rootDir: string): string {
  return path.join(
    rootDir,
    MODULES_CHECK_STATE_DIR_NAME,
    MODULES_CHECK_RESULT_FILE_NAME,
  )
}

/** Where a successful check took its catalog. Old result files omit it → null. */
export type ModulesCheckSource = 'stable' | 'local' | null

export type ModulesCheckResult = {
  /** Last successfully downloaded catalog (array). Kept on failure. */
  catalog: ModuleCatalogRow[]
  /** `@seraxes/core` version on `stable` (root package.json version). Kept on failure. */
  coreVersion: string
  /** ISO timestamp of this check attempt. */
  checkedAt: string
  /** Set when the download failed; null on success. */
  error: string | null
  /**
   * Catalog origin for a successful check. `"stable"` from git stable;
   * `"local"` only when `STARFORGE_MODULES_CHECK_ALLOW_LOCAL=1`.
   * Failed fetches store `null` (not `"stable"`). Old files omit it → null.
   */
  source: ModulesCheckSource
}

export type ModulesCheckFetchOk = {
  ok: true
  catalog: ModuleCatalogRow[]
  coreVersion: string
}

export type ModulesCheckFetchFail = {
  ok: false
  error: string
}

export type ModulesCheckFetchResult = ModulesCheckFetchOk | ModulesCheckFetchFail

export type ModulesCheckFetch = (input: {
  catalogUrl: string
  packageJsonUrl: string
  token: string | null
}) => Promise<ModulesCheckFetchResult>

export function emptyModulesCheckResult(checkedAt: string): ModulesCheckResult {
  return {
    catalog: [],
    coreVersion: '',
    checkedAt,
    error: null,
    source: null,
  }
}

/**
 * Merge a fetch outcome onto the previous result.
 * Failure keeps previous catalog and core version, records the error, and
 * clears source (a failed fetch is not a successful stable or local check).
 */
export function mergeModulesCheckResult(input: {
  previous: ModulesCheckResult | null
  fetch: ModulesCheckFetchResult
  checkedAt: string
  /** Required on success: `"stable"` or `"local"`. Ignored on failure. */
  source?: Exclude<ModulesCheckSource, null> | null
}): ModulesCheckResult {
  const previous = input.previous ?? emptyModulesCheckResult(input.checkedAt)
  if (input.fetch.ok) {
    const source =
      input.source === 'local' ? 'local' : 'stable'
    return {
      catalog: input.fetch.catalog,
      coreVersion: input.fetch.coreVersion,
      checkedAt: input.checkedAt,
      error: null,
      source,
    }
  }
  return {
    catalog: previous.catalog,
    coreVersion: previous.coreVersion,
    checkedAt: input.checkedAt,
    error: input.fetch.error,
    source: null,
  }
}

export function parseModulesCheckResultJson(
  body: string,
): ModulesCheckResult | null {
  try {
    const raw = JSON.parse(body) as Partial<ModulesCheckResult>
    if (!Array.isArray(raw.catalog)) return null
    if (typeof raw.coreVersion !== 'string') return null
    if (typeof raw.checkedAt !== 'string') return null
    if (raw.error !== null && typeof raw.error !== 'string') return null
    let source: ModulesCheckSource = null
    if (raw.source === 'stable' || raw.source === 'local') {
      source = raw.source
    } else if (raw.source !== undefined && raw.source !== null) {
      return null
    }
    return {
      catalog: raw.catalog as ModuleCatalogRow[],
      coreVersion: raw.coreVersion,
      checkedAt: raw.checkedAt,
      error: raw.error ?? null,
      source,
    }
  } catch {
    return null
  }
}

function catalogPackageName(row: ModuleCatalogRow): string {
  return row.package.trim() || row.parentPackage.trim()
}

/**
 * Rows for Module Manager and `modules apply`.
 * A check that has not run yet has an empty catalog. Use the catalog file
 * shipped in the install tree so the list is not blank.
 * When the check has rows, keep that list, version, and locked flag.
 * Fill a missing description from the shipped file.
 * An unlocked row with an empty package and empty parent package takes
 * `package`, `parentPackage`, and a missing `core` floor from the shipped
 * row when that shipped row is unlocked and names a package. Stable’s own
 * package name stays. This fill is not written back into the result file
 * and does not set source to `"stable"`.
 */
export function modulesCatalogForPage(
  check: ModulesCheckResult,
  shipped: readonly ModuleCatalogRow[],
): ModulesCheckResult {
  if (check.catalog.length === 0) {
    if (shipped.length === 0) return check
    return {
      ...check,
      catalog: shipped.map((row) => ({ ...row })),
    }
  }
  if (shipped.length === 0) return check
  const shippedById = new Map(shipped.map((row) => [row.id, row]))
  let changed = false
  const catalog = check.catalog.map((row) => {
    const fromShip = shippedById.get(row.id)
    const description =
      row.description?.trim() || fromShip?.description?.trim() || ''
    const descriptionChanged = description !== (row.description ?? '')
    const adoptPackage =
      fromShip != null &&
      !row.locked &&
      !fromShip.locked &&
      !catalogPackageName(row) &&
      Boolean(catalogPackageName(fromShip))
    if (!descriptionChanged && !adoptPackage) return row
    changed = true
    if (!adoptPackage || fromShip == null) return { ...row, description }
    const core = row.core?.trim() ? row.core : fromShip.core
    return {
      ...row,
      description,
      package: fromShip.package,
      parentPackage: fromShip.parentPackage,
      ...(core ? { core } : {}),
    }
  })
  if (!changed) return check
  return { ...check, catalog }
}
