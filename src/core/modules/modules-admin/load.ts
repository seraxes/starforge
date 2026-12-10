/**
 * Load inputs for Settings → Modules (M4).
 * Reads the last check result, installed Core version, allowlist, and pack versions.
 */

import 'server-only'

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { ALLOWLISTED_MODULE_IDS } from '@/generated/module-registry'

import type { ModuleCatalogRow } from './catalog-row'
import {
  emptyModulesCheckResult,
  modulesCatalogForPage,
  modulesCheckResultPath,
  parseModulesCheckResultJson,
  type ModulesCheckResult,
} from './check-result'
import {
  planModulesRows,
  type ModulesRowsPlan,
  type PlanModulesRowsInput,
} from './row-plan'
import {
  parseModulesTaskProgress,
  type ModulesTaskProgress,
} from './task-progress'

export type ModulesAdminLoadDeps = {
  /** Override result path (tests / local). Defaults to `<root>/.starforge/modules-check-result.json`. */
  resultPath?: string
  /** Injected result — tests skip disk. */
  checkResult?: ModulesCheckResult | null
  /** Injected Core version — tests skip package.json. */
  installedCoreVersion?: string
  /** Injected allowlist — defaults to generated ALLOWLISTED_MODULE_IDS. */
  allowlist?: readonly string[]
  /** Injected pack versions — tests skip node_modules. */
  installedPackVersions?: Readonly<Record<string, string>>
  /** Working directory for package.json / node_modules. Defaults to cwd. */
  rootDir?: string
  readFile?: (filePath: string) => string | null
}

export type ModulesAdminPageData = {
  check: ModulesCheckResult
  installedCoreVersion: string
  allowlist: readonly string[]
  installedPackVersions: Readonly<Record<string, string>>
  plan: ModulesRowsPlan
}

function readShippedCatalog(
  rootDir: string,
  readFile: (filePath: string) => string | null,
): ModuleCatalogRow[] {
  const body = readFile(path.join(rootDir, 'module-catalog.json'))
  if (!body) return []
  try {
    const raw = JSON.parse(body) as unknown
    if (!Array.isArray(raw)) return []
    return raw as ModuleCatalogRow[]
  } catch {
    return []
  }
}

function defaultReadFile(filePath: string): string | null {
  try {
    if (!existsSync(filePath)) return null
    return readFileSync(filePath, 'utf8')
  } catch {
    return null
  }
}

/** Resolve where the last modules-check result is stored. */
export function resolveModulesCheckResultPath(
  override?: string | null,
  rootDir: string = process.cwd(),
): string {
  const fromEnv = process.env.STARFORGE_MODULES_CHECK_RESULT_PATH?.trim()
  if (override?.trim()) return override.trim()
  if (fromEnv) return fromEnv
  return modulesCheckResultPath(rootDir)
}

export function readModulesCheckResultFromDisk(
  resultPath: string,
  readFile: (filePath: string) => string | null = defaultReadFile,
): ModulesCheckResult | null {
  const body = readFile(resultPath)
  if (body == null) return null
  return parseModulesCheckResultJson(body)
}

/**
 * Latest host / install.sh progress line for Settings → Modules.
 * Used on page load so a post-restart reload can show Complete without
 * waiting on a stale Server Action poll.
 */
export function readModulesTaskProgressFromDisk(
  rootDir: string = process.cwd(),
  readFile: (filePath: string) => string | null = defaultReadFile,
): ModulesTaskProgress | null {
  const body = readFile(path.join(rootDir, '.starforge', 'modules-progress.json'))
  if (body == null) return null
  return parseModulesTaskProgress(body)
}

/**
 * Installed `@seraxes/core` version = root package.json version on a live
 * install (the packed core). Falls back to empty when unreadable.
 */
export function readInstalledCoreVersion(
  rootDir: string,
  readFile: (filePath: string) => string | null = defaultReadFile,
): string {
  const body = readFile(path.join(rootDir, 'package.json'))
  if (body == null) return ''
  try {
    const raw = JSON.parse(body) as { version?: unknown; name?: unknown }
    if (typeof raw.version === 'string' && raw.version.trim()) {
      return raw.version.trim()
    }
  } catch {
    /* ignore */
  }
  return ''
}

/**
 * Installed `@seraxes/module-*` versions from node_modules, else package.json
 * dependency ranges when a concrete version is present.
 */
export function readInstalledPackVersions(
  rootDir: string,
  readFile: (filePath: string) => string | null = defaultReadFile,
): Record<string, string> {
  const out: Record<string, string> = {}
  const rootPkgBody = readFile(path.join(rootDir, 'package.json'))
  if (rootPkgBody == null) return out
  let deps: Record<string, string> = {}
  try {
    const raw = JSON.parse(rootPkgBody) as {
      dependencies?: Record<string, string>
      optionalDependencies?: Record<string, string>
    }
    deps = {
      ...(raw.dependencies ?? {}),
      ...(raw.optionalDependencies ?? {}),
    }
  } catch {
    return out
  }

  for (const [name, range] of Object.entries(deps)) {
    if (!name.startsWith('@seraxes/module-')) continue
    const nmBody = readFile(
      path.join(rootDir, 'node_modules', name, 'package.json'),
    )
    if (nmBody) {
      try {
        const nm = JSON.parse(nmBody) as { version?: unknown }
        if (typeof nm.version === 'string' && nm.version.trim()) {
          out[name] = nm.version.trim()
          continue
        }
      } catch {
        /* fall through */
      }
    }
    // Monorepo checkout: workspace:* packs live under packages/module-*.
    const localId = name.slice('@seraxes/module-'.length)
    const localBody = readFile(
      path.join(rootDir, 'packages', `module-${localId}`, 'package.json'),
    )
    if (localBody) {
      try {
        const local = JSON.parse(localBody) as { version?: unknown }
        if (typeof local.version === 'string' && local.version.trim()) {
          out[name] = local.version.trim()
          continue
        }
      } catch {
        /* fall through */
      }
    }
    const match = String(range).match(/(\d+\.\d+\.\d+(?:-[^\s]+)?)/)
    if (match?.[1]) out[name] = match[1]
  }
  return out
}

/**
 * Build the page plan. Tests inject check / versions; production reads disk.
 */
export function loadModulesAdminPageData(
  deps: ModulesAdminLoadDeps = {},
): ModulesAdminPageData {
  const readFile = deps.readFile ?? defaultReadFile
  const rootDir = deps.rootDir?.trim() || process.cwd()
  const resultPath = resolveModulesCheckResultPath(deps.resultPath, rootDir)

  const loaded =
    deps.checkResult !== undefined
      ? (deps.checkResult ?? emptyModulesCheckResult(new Date(0).toISOString()))
      : (readModulesCheckResultFromDisk(resultPath, readFile) ??
        emptyModulesCheckResult(new Date(0).toISOString()))
  const check = modulesCatalogForPage(loaded, readShippedCatalog(rootDir, readFile))

  const installedCoreVersion =
    deps.installedCoreVersion ??
    readInstalledCoreVersion(rootDir, readFile)

  const allowlist = deps.allowlist ?? ALLOWLISTED_MODULE_IDS

  const installedPackVersions =
    deps.installedPackVersions ??
    readInstalledPackVersions(rootDir, readFile)

  const input: PlanModulesRowsInput = {
    check,
    installedCoreVersion,
    allowlist,
    installedPackVersions,
  }
  const plan = planModulesRows(input)

  return {
    check,
    installedCoreVersion,
    allowlist,
    installedPackVersions,
    plan,
  }
}
