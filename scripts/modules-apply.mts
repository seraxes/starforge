/**
 * Settings → Modules pack apply CLI (M5).
 *
 * Usage:
 *   npx tsx scripts/modules-apply.mts <install|update|remove> <id>
 *   bash install.sh modules apply <install|update|remove> <id>
 *
 * Plans allowlist write from the last modules-check result + M3 row plan,
 * then modules:sync → db:migrate → build → restart. One id only.
 * Does not seed, does not create a second owner, does not drop sf_* tables.
 * Uses the instance’s existing STARFORGE_MODULE_SOURCE.
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import {
  parseModulesCheckResultJson,
  type ModulesCheckResult,
} from './lib/modules-check.mts'
import {
  parseModulesApplyArgv,
  planModulesApply,
  resolveAllowlistIdsFromFile,
  runModulesApplyPlan,
  type ModulesApplyAllowlistFile,
  type ModulesApplyStep,
} from './lib/modules-apply.mts'
import { DEFAULT_MODULES_CHECK_RESULT_PATH } from '../src/core/modules/modules-admin/check-result.ts'

function fail(message: string): never {
  console.error(`FAIL  modules-apply: ${message}`)
  process.exit(1)
}

function log(message: string): void {
  console.log(`modules-apply: ${message}`)
}

function readJsonFile(filePath: string): string | null {
  try {
    if (!existsSync(filePath)) return null
    return readFileSync(filePath, 'utf8')
  } catch {
    return null
  }
}

function readAllowlist(rootDir: string): ModulesApplyAllowlistFile {
  const allowlistPath = path.join(rootDir, 'starforge.modules.json')
  const body = readJsonFile(allowlistPath)
  if (body == null) fail(`Missing ${allowlistPath}`)
  try {
    return JSON.parse(body) as ModulesApplyAllowlistFile
  } catch {
    fail(`Invalid JSON in ${allowlistPath}`)
  }
}

function readInstalledCoreVersion(rootDir: string): string {
  const body = readJsonFile(path.join(rootDir, 'package.json'))
  if (body == null) return ''
  try {
    const raw = JSON.parse(body) as { version?: unknown }
    return typeof raw.version === 'string' ? raw.version.trim() : ''
  } catch {
    return ''
  }
}

function readInstalledPackVersions(rootDir: string): Record<string, string> {
  const out: Record<string, string> = {}
  const rootPkgBody = readJsonFile(path.join(rootDir, 'package.json'))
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
    const nmBody = readJsonFile(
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
    const match = String(range).match(/(\d+\.\d+\.\d+(?:-[^\s]+)?)/)
    if (match?.[1]) out[name] = match[1]
  }
  return out
}

function resolveCheckResultPath(): string {
  return (
    process.env.STARFORGE_MODULES_CHECK_RESULT_PATH?.trim() ||
    DEFAULT_MODULES_CHECK_RESULT_PATH
  )
}

function readCheck(resultPath: string): ModulesCheckResult {
  const body = readJsonFile(resultPath)
  if (body == null) {
    fail(
      `Missing modules-check result at ${resultPath}. Run Check now first.`,
    )
  }
  const parsed = parseModulesCheckResultJson(body)
  if (!parsed) fail(`Invalid modules-check result at ${resultPath}`)
  return parsed
}

function runStep(step: ModulesApplyStep, cwd: string): void {
  if (step.phase === 'restart') {
    const result = spawnSync(step.args[0]!, step.args.slice(1), {
      cwd,
      stdio: 'inherit',
      shell: false,
      env: process.env,
    })
    if (result.status !== 0) {
      throw new Error(
        `${step.phase} failed (exit ${result.status ?? 'unknown'})`,
      )
    }
    return
  }
  const result = spawnSync(step.args[0]!, step.args.slice(1), {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: process.env,
  })
  if (result.status !== 0) {
    throw new Error(`${step.phase} failed (exit ${result.status ?? 'unknown'})`)
  }
}

async function main(): Promise<void> {
  const parsed = parseModulesApplyArgv(process.argv.slice(2))
  if (!parsed.ok) fail(parsed.detail)

  const rootDir = process.cwd()
  const allowlistPath = path.join(rootDir, 'starforge.modules.json')
  const allowlistFile = readAllowlist(rootDir)
  const allowlistIds = resolveAllowlistIdsFromFile(allowlistFile)
  const check = readCheck(resolveCheckResultPath())

  const plan = planModulesApply({
    action: parsed.action,
    id: parsed.id,
    check,
    installedCoreVersion: readInstalledCoreVersion(rootDir),
    allowlistIds,
    installedPackVersions: readInstalledPackVersions(rootDir),
    allowlistFile,
  })

  if (!plan.ok) fail(plan.detail)

  log(plan.detail)
  const ran = await runModulesApplyPlan(plan, {
    writeAllowlist: (file) => {
      writeFileSync(allowlistPath, `${JSON.stringify(file, null, 2)}\n`, 'utf8')
      log(`wrote ${allowlistPath}`)
    },
    runStep: (step) => {
      log(`step ${step.phase}: ${step.args.join(' ')}`)
      runStep(step, rootDir)
    },
  })
  if (!ran.ok) fail(ran.detail)
  log('done')
}

main().catch((err) => {
  fail(err instanceof Error ? err.message : String(err))
})
