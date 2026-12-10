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
 * Loads /etc/starforge/starforge.env and the npm token the same way update does
 * (STARFORGE_MODULE_SOURCE=registry). Shares the update lock with update /
 * core-update. Restores starforge.modules.json if a later step fails.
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
  planModulesApplyBatch,
  resolveAllowlistIdsFromFile,
  runModulesApplyPlan,
  viewNpmPackageVersion,
  type ModulesApplyAllowlistFile,
  type ModulesApplyStep,
} from './lib/modules-apply.mts'
import { modulesCheckResultPath } from '../src/core/modules/modules-admin/check-result.ts'
import {
  DEFAULT_ENV_FILE_PATH,
  DEFAULT_NPM_AUTH_FILE_PATH,
  STARFORGE_SERVICE_USER,
  ensureInstallerUmask,
  serviceUserExecPlans,
  serviceUserRuntimeEnv,
  serviceUserTreePlans,
} from './lib/install-core.mts'
import { loadEnvForNpmFromFiles } from './lib/install-env.mts'
import { withInstallUpdateLock } from './lib/install-update-lock.mts'
import {
  modulesTaskProgressPath,
  writeModulesTaskProgress,
} from './lib/modules-task-progress.mts'

function fail(message: string): never {
  console.error(`FAIL  modules-apply: ${message}`)
  process.exit(1)
}

function log(message: string): void {
  console.log(`modules-apply: ${message}`)
}

function reportPackProgress(
  rootDir: string,
  action: 'install' | 'update' | 'remove',
  id: string,
  key: string,
): void {
  try {
    writeModulesTaskProgress(rootDir, {
      target: id,
      action,
      kind: 'pack',
      key,
    })
    if (process.platform !== 'win32') {
      spawnSync('chown', [
        `${STARFORGE_SERVICE_USER}:${STARFORGE_SERVICE_USER}`,
        modulesTaskProgressPath(rootDir),
      ])
    }
  } catch (err) {
    log(
      `progress not written: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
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
    modulesCheckResultPath(process.cwd())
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

function isRootProcess(): boolean {
  return typeof process.getuid === 'function' && process.getuid() === 0
}

let serviceTreePreparedFor = ''

function ensureServiceUserTree(targetDir: string): void {
  if (process.platform === 'win32' || !isRootProcess()) return
  if (serviceTreePreparedFor === targetDir) return
  for (const plan of serviceUserTreePlans(targetDir)) {
    const result = spawnSync(plan.command, plan.args, { encoding: 'utf8' })
    if (result.status !== 0) {
      const detail =
        (typeof result.stderr === 'string' ? result.stderr : '') ||
        (typeof result.stdout === 'string' ? result.stdout : '') ||
        result.error?.message ||
        'failed'
      throw new Error(
        `${plan.command} ${targetDir} as ${STARFORGE_SERVICE_USER} failed: ${detail}`,
      )
    }
  }
  serviceTreePreparedFor = targetDir
  log(`App directories are owned by ${STARFORGE_SERVICE_USER}`)
}

function runAsStarforge(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): void {
  ensureServiceUserTree(cwd)
  const runEnv = serviceUserRuntimeEnv(env, cwd)
  let lastDetail = 'runuser and sudo missing'
  for (const plan of serviceUserExecPlans(command, args)) {
    const result = spawnSync(plan.command, plan.args, {
      cwd,
      stdio: 'inherit',
      shell: false,
      env: runEnv,
    })
    if (result.status === 0) return
    if (result.status !== null) {
      throw new Error(
        `${command} ${args.join(' ')} as ${STARFORGE_SERVICE_USER} failed (exit ${result.status})`,
      )
    }
    lastDetail = result.error?.message ?? lastDetail
  }
  throw new Error(`Could not start ${command} as ${STARFORGE_SERVICE_USER}: ${lastDetail}`)
}

function runStep(
  step: ModulesApplyStep,
  cwd: string,
  npmEnv: NodeJS.ProcessEnv,
): void {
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
  if (isRootProcess() && step.args[0] === 'npm') {
    runAsStarforge(step.args[0], step.args.slice(1), cwd, npmEnv)
    return
  }
  const result = spawnSync(step.args[0]!, step.args.slice(1), {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: npmEnv,
  })
  if (result.status !== 0) {
    throw new Error(`${step.phase} failed (exit ${result.status ?? 'unknown'})`)
  }
}

async function main(): Promise<void> {
  ensureInstallerUmask()
  const parsed = parseModulesApplyArgv(process.argv.slice(2))
  if (!parsed.ok) fail(parsed.detail)

  const rootDir = process.cwd()
  const envFilePath =
    process.env.STARFORGE_ENV_FILE?.trim() || DEFAULT_ENV_FILE_PATH
  const npmAuthFilePath =
    process.env.STARFORGE_NPM_AUTH_FILE?.trim() || DEFAULT_NPM_AUTH_FILE_PATH

  const locked = await withInstallUpdateLock({
    installDir: rootDir,
    run: async () => {
      const loaded = loadEnvForNpmFromFiles({
        envFilePath,
        npmAuthFilePath,
      })
      if (!loaded.ok) fail(loaded.detail)
      const npmEnv = loaded.env

      const allowlistPath = path.join(rootDir, 'starforge.modules.json')
      const allowlistFile = readAllowlist(rootDir)
      const allowlistIds = resolveAllowlistIdsFromFile(allowlistFile)
      const check = readCheck(resolveCheckResultPath())

      const plan =
        parsed.action === 'batch'
          ? planModulesApplyBatch({
              ids: parsed.ids,
              check,
              installedCoreVersion: readInstalledCoreVersion(rootDir),
              allowlistIds,
              installedPackVersions: readInstalledPackVersions(rootDir),
              allowlistFile,
            })
          : planModulesApply({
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
      const progressAction = parsed.action === 'batch' ? 'update' : parsed.action
      const progressId = parsed.action === 'batch' ? 'batch' : parsed.id
      const progressKey: Record<string, string> = {
        'modules-sync': 'sync',
        'db-migrate': 'migrate',
        build: 'build',
        restart: 'restart',
      }
      const ran = await runModulesApplyPlan(
        plan,
        {
          snapshotAllowlist: () => readFileSync(allowlistPath),
          writeAllowlist: (file) => {
            reportPackProgress(rootDir, progressAction, progressId, 'allowlist')
            writeFileSync(
              allowlistPath,
              `${JSON.stringify(file, null, 2)}\n`,
              'utf8',
            )
            log(`wrote ${allowlistPath}`)
          },
          restoreAllowlist: (snapshot) => {
            writeFileSync(allowlistPath, snapshot)
            log(`restored ${allowlistPath} after step failure`)
          },
          runStep: (step) => {
            const key = progressKey[step.phase]
            if (key) reportPackProgress(rootDir, progressAction, progressId, key)
            log(`step ${step.phase}: ${step.args.join(' ')}`)
            runStep(step, rootDir, npmEnv)
          },
        },
        {
          previousAllowlist: allowlistFile,
          viewPackageVersion: (name, version) =>
            viewNpmPackageVersion(name, version, npmEnv),
        },
      )
      if (!ran.ok) fail(ran.detail)
      log('done')
    },
  })
  if (!locked.ok) fail(locked.detail)
}

main().catch((err) => {
  fail(err instanceof Error ? err.message : String(err))
})
