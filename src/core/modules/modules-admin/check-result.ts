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

export type ModulesCheckResult = {
  /** Last successfully downloaded catalog (array). Kept on failure. */
  catalog: ModuleCatalogRow[]
  /** `@seraxes/core` version on `stable` (root package.json version). Kept on failure. */
  coreVersion: string
  /** ISO timestamp of this check attempt. */
  checkedAt: string
  /** Set when the download failed; null on success. */
  error: string | null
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

export function emptyModulesCheckResult(checkedAt: string): ModulesCheckResult {
  return {
    catalog: [],
    coreVersion: '',
    checkedAt,
    error: null,
  }
}

/**
 * Merge a fetch outcome onto the previous result.
 * Failure keeps previous catalog and core version and records the error.
 */
export function mergeModulesCheckResult(input: {
  previous: ModulesCheckResult | null
  fetch: ModulesCheckFetchResult
  checkedAt: string
}): ModulesCheckResult {
  const previous = input.previous ?? emptyModulesCheckResult(input.checkedAt)
  if (input.fetch.ok) {
    return {
      catalog: input.fetch.catalog,
      coreVersion: input.fetch.coreVersion,
      checkedAt: input.checkedAt,
      error: null,
    }
  }
  return {
    catalog: previous.catalog,
    coreVersion: previous.coreVersion,
    checkedAt: input.checkedAt,
    error: input.fetch.error,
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
    return {
      catalog: raw.catalog as ModuleCatalogRow[],
      coreVersion: raw.coreVersion,
      checkedAt: raw.checkedAt,
      error: raw.error ?? null,
    }
  } catch {
    return null
  }
}

/**
 * Rows for Module Manager. A check that has not run yet has an empty catalog.
 * Use the catalog file shipped in the install tree so the list is not blank.
 * When the check has rows, keep them and fill a missing description from that file.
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
  const descriptions = new Map<string, string>()
  for (const row of shipped) {
    const description = row.description?.trim()
    if (row.id && description) descriptions.set(row.id, description)
  }
  if (descriptions.size === 0) return check
  return {
    ...check,
    catalog: check.catalog.map((row) => ({
      ...row,
      description: row.description?.trim() || descriptions.get(row.id) || '',
    })),
  }
}
