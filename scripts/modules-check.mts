/**
 * Settings → Modules check CLI (M2).
 *
 * Downloads `module-catalog.json` and the root `package.json` version from the
 * git `stable` branch. Writes one local result. Check now and the daily timer
 * share this command (`planModulesCheckArgv`).
 *
 * A failed stable fetch keeps the previous catalog, records the error, and
 * exits 1. The local `module-catalog.json` is used only when
 * `STARFORGE_MODULES_CHECK_ALLOW_LOCAL=1` (dev).
 *
 * Usage:
 *   npx tsx scripts/modules-check.mts
 *   npx tsx scripts/modules-check.mts --result-path /var/www/starforge/.starforge/modules-check-result.json
 *   npx tsx scripts/modules-check.mts --npm-auth-file /etc/starforge/npm-token
 *
 * Does not change starforge.modules.json, does not run modules:sync, does not
 * download @seraxes/core, and does not restart the service.
 * NODE_AUTH_TOKEN is read from the npm-token file — never argv, never env keys,
 * never logged.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { assertArgvHasNoSecrets } from './lib/install-core.mts'
import {
  DEFAULT_NPM_AUTH_FILE_PATH,
  modulesCheckResultPath,
  STABLE_MODULE_CATALOG_URL,
  STABLE_PACKAGE_JSON_URL,
  parseModulesCheckResultJson,
  parseStableCatalogBody,
  parseStableCoreVersion,
  readLocalModulesCheckFiles,
  readNpmAuthTokenFromFile,
  runModulesCheck,
  type ModulesCheckFetchResult,
  type ModulesCheckResult,
} from './lib/modules-check.mts'

function fail(message: string): never {
  console.error(`FAIL  modules-check: ${message}`)
  process.exit(1)
}

function log(message: string): void {
  console.log(`modules-check: ${message}`)
}

function parseArgs(argv: readonly string[]): {
  resultPath: string
  npmAuthFilePath: string
} {
  const secretArgv = assertArgvHasNoSecrets(argv)
  if (!secretArgv.ok) fail(secretArgv.detail)

  let resultPath =
    process.env.STARFORGE_MODULES_CHECK_RESULT_PATH?.trim() ||
    modulesCheckResultPath(process.cwd())
  let npmAuthFilePath = DEFAULT_NPM_AUTH_FILE_PATH

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    if (arg === '--result-path' || arg.startsWith('--result-path=')) {
      const value =
        arg === '--result-path' ? argv[++i] : arg.slice('--result-path='.length)
      if (!value?.trim()) fail('--result-path requires a path')
      resultPath = value.trim()
      continue
    }
    if (arg === '--npm-auth-file' || arg.startsWith('--npm-auth-file=')) {
      const value =
        arg === '--npm-auth-file'
          ? argv[++i]
          : arg.slice('--npm-auth-file='.length)
      if (!value?.trim()) fail('--npm-auth-file requires a path')
      npmAuthFilePath = value.trim()
      continue
    }
    if (arg.startsWith('-')) {
      fail(`Unknown flag: ${arg}`)
    }
  }

  return { resultPath, npmAuthFilePath }
}

function readTextFileOrNull(filePath: string): string | null {
  try {
    if (!existsSync(filePath)) return null
    return readFileSync(filePath, 'utf8')
  } catch {
    return null
  }
}

function readPreviousResult(resultPath: string): ModulesCheckResult | null {
  const body = readTextFileOrNull(resultPath)
  if (body == null) return null
  return parseModulesCheckResultJson(body)
}

function writeResult(resultPath: string, result: ModulesCheckResult): void {
  const dir = path.dirname(resultPath)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
}

/**
 * Fetch both stable URLs. Authorization uses the npm-token file when present.
 * Never logs the token.
 */
async function fetchStableFromGitHub(input: {
  catalogUrl: string
  packageJsonUrl: string
  token: string | null
}): Promise<ModulesCheckFetchResult> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.raw',
    'User-Agent': 'starforge-modules-check',
  }
  if (input.token) {
    headers.Authorization = `Bearer ${input.token}`
  }

  try {
    const [catalogRes, packageRes] = await Promise.all([
      fetch(input.catalogUrl, { headers }),
      fetch(input.packageJsonUrl, { headers }),
    ])

    if (!catalogRes.ok) {
      return {
        ok: false,
        error: `Failed to download module-catalog.json from stable (${catalogRes.status})`,
      }
    }
    if (!packageRes.ok) {
      return {
        ok: false,
        error: `Failed to download package.json from stable (${packageRes.status})`,
      }
    }

    const catalogBody = await catalogRes.text()
    const packageJsonBody = await packageRes.text()
    const catalog = parseStableCatalogBody(catalogBody)
    const coreVersion = parseStableCoreVersion(packageJsonBody)
    return { ok: true, catalog, coreVersion }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { ok: false, error: `Failed to download from stable: ${message}` }
  }
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseArgs(argv)
  const token = readNpmAuthTokenFromFile(
    parsed.npmAuthFilePath,
    readTextFileOrNull,
  )

  const allowLocal =
    process.env.STARFORGE_MODULES_CHECK_ALLOW_LOCAL?.trim() === '1'

  const result = await runModulesCheck({
    fetchStable: fetchStableFromGitHub,
    resultPath: parsed.resultPath,
    readPrevious: readPreviousResult,
    writeResult,
    token,
    catalogUrl: STABLE_MODULE_CATALOG_URL,
    packageJsonUrl: STABLE_PACKAGE_JSON_URL,
    ...(allowLocal
      ? {
          readLocalFallback: () =>
            readLocalModulesCheckFiles(process.cwd(), readTextFileOrNull),
        }
      : {}),
  })

  if (result.error) {
    log(`check failed at ${result.checkedAt}: ${result.error}`)
    log(
      `kept previous catalog (${result.catalog.length} rows) and core version ${result.coreVersion || '(none)'}`,
    )
    return 1
  }

  if (result.source === 'local') {
    log(
      `stable unreachable; used local module-catalog.json (${result.catalog.length} rows, core ${result.coreVersion})`,
    )
  } else {
    log(
      `ok at ${result.checkedAt}: ${result.catalog.length} catalog rows, core ${result.coreVersion}`,
    )
  }
  return 0
}

const entry = process.argv[1]
if (
  entry &&
  (entry.endsWith('modules-check.mts') ||
    entry.endsWith('modules-check.ts') ||
    entry.includes('modules-check'))
) {
  main().then(
    (code) => {
      process.exit(code)
    },
    (err) => {
      console.error(err)
      process.exit(1)
    },
  )
}
