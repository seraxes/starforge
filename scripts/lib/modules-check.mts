/**
 * Settings → Modules check (M2).
 *
 * Downloads `module-catalog.json` and the root `package.json` version from the
 * git `stable` branch (same commit). Writes one local result: catalog, core
 * version, time, error, source. A failed download keeps the previous catalog
 * and core version, records the error, clears source, and is not a success —
 * the shipped `module-catalog.json` is never treated as a successful check by
 * default. Local fallback is only when the caller injects `readLocalFallback`
 * (`STARFORGE_MODULES_CHECK_ALLOW_LOCAL=1` on the CLI). Prefer `stable`
 * whenever it responds. At read time, an unlocked row with an empty package
 * still takes its package name from the shipped catalog. That fill is not
 * written back into the result file and does not count as a local check.
 *
 * Check now and the daily timer share the same argv (`planModulesCheckArgv`).
 * Systemd unit text: `scripts/lib/modules-check-timer.mts` (M6).
 *
 * Does not change `starforge.modules.json`, does not run `modules:sync`, does
 * not download `@seraxes/core`, and does not restart the service.
 * Token comes from the installer npm-token file — never from `starforge.env`,
 * never logged, never copied into the result.
 *
 * Callers inject the download and the result path. Tests do not call GitHub.
 *
 * Result types / parse / merge live in Core
 * (`src/core/modules/modules-admin/check-result.ts`) for the Settings page.
 */

import path from 'node:path'

import {
  modulesCatalogForPage,
  modulesCheckResultPath,
  emptyModulesCheckResult,
  mergeModulesCheckResult,
  parseModulesCheckResultJson,
  type ModulesCheckFetch,
  type ModulesCheckFetchFail,
  type ModulesCheckFetchOk,
  type ModulesCheckFetchResult,
  type ModulesCheckResult,
} from '../../src/core/modules/modules-admin/check-result.ts'
import type { ModuleCatalogRow } from '../../src/core/modules/modules-admin/catalog-row.ts'
import {
  MODULES_CHECK_SCRIPT,
  MODULES_CHECK_TSX_CLI,
  planModulesCheckArgv,
  planModulesCheckDailyArgv,
  planModulesCheckNowArgv,
  type ModulesCheckArgvOpts,
  type ModulesCheckCommand,
} from '../../src/core/modules/modules-admin/check-argv.ts'
import { catalogRowRegistryPinError } from '../../src/core/modules/modules-admin/registry-pin.ts'
import { CORE_PACKAGE_NAME } from '../../src/core/modules/modules-admin/row-plan.ts'
import { DEFAULT_NPM_AUTH_FILE_PATH } from './install-core.mts'

export {
  modulesCatalogForPage,
  modulesCheckResultPath,
  emptyModulesCheckResult,
  mergeModulesCheckResult,
  parseModulesCheckResultJson,
  type ModulesCheckFetch,
  type ModulesCheckFetchFail,
  type ModulesCheckFetchOk,
  type ModulesCheckFetchResult,
  type ModulesCheckResult,
}
export {
  MODULES_CHECK_SCRIPT,
  MODULES_CHECK_TSX_CLI,
  planModulesCheckArgv,
  planModulesCheckDailyArgv,
  planModulesCheckNowArgv,
  type ModulesCheckArgvOpts,
  type ModulesCheckCommand,
}
export { DEFAULT_NPM_AUTH_FILE_PATH, CORE_PACKAGE_NAME }

export const MODULES_CHECK_BRANCH = 'stable'
export const MODULES_CHECK_REPO = 'seraxes/starforge'

export const STABLE_MODULE_CATALOG_URL = `https://raw.githubusercontent.com/${MODULES_CHECK_REPO}/${MODULES_CHECK_BRANCH}/module-catalog.json`
export const STABLE_PACKAGE_JSON_URL = `https://raw.githubusercontent.com/${MODULES_CHECK_REPO}/${MODULES_CHECK_BRANCH}/package.json`

export function parseStableCatalogBody(body: string): ModuleCatalogRow[] {
  const raw = JSON.parse(body) as unknown
  if (!Array.isArray(raw)) {
    throw new Error('module-catalog.json on stable must be an array')
  }
  const rows: ModuleCatalogRow[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('module-catalog.json on stable has an invalid row')
    }
    const row = entry as ModuleCatalogRow
    const pinError = catalogRowRegistryPinError(row)
    if (pinError) throw new Error(pinError)
    rows.push(row)
  }
  return rows
}

export function parseStableCoreVersion(packageJsonBody: string): string {
  const raw = JSON.parse(packageJsonBody) as { version?: unknown }
  if (typeof raw.version !== 'string' || !raw.version.trim()) {
    throw new Error('stable package.json is missing a version field')
  }
  return raw.version.trim()
}

/**
 * Read the installer npm-token file. Returns null when missing or empty.
 * Never log the return value.
 */
export function readNpmAuthTokenFromFile(
  authFilePath: string,
  readFile: (path: string) => string | null,
): string | null {
  const raw = readFile(authFilePath)
  if (raw == null) return null
  const token = raw.trim()
  return token.length > 0 ? token : null
}

/**
 * Read catalog + core version from a local checkout / install tree.
 * Returns null when either file is missing or invalid.
 */
export function readLocalModulesCheckFiles(
  rootDir: string,
  readFile: (filePath: string) => string | null,
): ModulesCheckFetchOk | null {
  const catalogBody = readFile(path.join(rootDir, 'module-catalog.json'))
  const packageBody = readFile(path.join(rootDir, 'package.json'))
  if (catalogBody == null || packageBody == null) return null
  try {
    return {
      ok: true,
      catalog: parseStableCatalogBody(catalogBody),
      coreVersion: parseStableCoreVersion(packageBody),
    }
  } catch {
    return null
  }
}

export type RunModulesCheckDeps = {
  fetchStable: ModulesCheckFetch
  resultPath: string
  readPrevious: (resultPath: string) => ModulesCheckResult | null
  writeResult: (resultPath: string, result: ModulesCheckResult) => void
  /** Token from `/etc/starforge/npm-token` (or injected). Never logged. */
  token: string | null
  now?: () => Date
  catalogUrl?: string
  packageJsonUrl?: string
  /**
   * When `stable` download fails, optional local tree fallback (dev only;
   * CLI wires this when `STARFORGE_MODULES_CHECK_ALLOW_LOCAL=1`).
   * Return null to keep the failure path (previous catalog + error, source null).
   */
  readLocalFallback?: () => ModulesCheckFetchOk | null
}

/**
 * Run one check. Side effects go only through injected readers/writers/fetch.
 */
export async function runModulesCheck(
  deps: RunModulesCheckDeps,
): Promise<ModulesCheckResult> {
  const checkedAt = (deps.now?.() ?? new Date()).toISOString()
  const previous = deps.readPrevious(deps.resultPath)
  let fetch = await deps.fetchStable({
    catalogUrl: deps.catalogUrl ?? STABLE_MODULE_CATALOG_URL,
    packageJsonUrl: deps.packageJsonUrl ?? STABLE_PACKAGE_JSON_URL,
    token: deps.token,
  })
  let source: 'stable' | 'local' | null = null
  if (fetch.ok) {
    source = 'stable'
  } else if (deps.readLocalFallback) {
    const local = deps.readLocalFallback()
    if (local) {
      fetch = local
      source = 'local'
    }
  }
  const result = mergeModulesCheckResult({ previous, fetch, checkedAt, source })
  deps.writeResult(deps.resultPath, result)
  return result
}
