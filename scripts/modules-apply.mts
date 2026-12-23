/**
 * Settings → Modules pack apply CLI (M5).
 *
 * Usage:
 *   npx tsx scripts/modules-apply.mts <install|update|remove> <id>
 *   bash install.sh modules apply <install|update|remove> <id>
 *
 * Plans the allowlist from the last modules-check result + M3 row plan, then
 * copies the live tree to `<install>.release` with cp -a --reflink=auto
 * (not a hardlink of node_modules; not media/ or .starforge/; seeds
 * .next/cache). The copy does not start unless free disk can hold the live
 * tree, the release copy, and one .previous. It writes the new allowlist
 * only there, and runs modules:sync and build as starforge at low CPU
 * priority (MemoryHigh from free-RAM heap + overhead; no MemoryMax)
 * while the service stays up. After the build exits 0: stop,
 * db:migrate, rename-exchange including the allowlist, start. Progress done
 * is written only when the loopback install check on 127.0.0.1:3000 reports
 * the build id from that build and the allowlist ids compiled into the
 * registry. A timeout or a failed start renames the new tree to `.failed`,
 * puts the previous tree back, starts the old service, and writes progress
 * failed. One id only.
 * Does not seed, does not create a second owner, does not drop sf_* tables.
 * Loads `<install>/.env` and the npm token the same way update does
 * (STARFORGE_MODULE_SOURCE=registry). Shares the update lock with update /
 * core-update. A failed copy or build deletes `.release` and leaves the live
 * allowlist in place. A failure after stop renames the previous tree back
 * and starts the old service.
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import {
  modulesCatalogForPage,
  parseModulesCheckResultJson,
  type ModulesCheckResult,
} from './lib/modules-check.mts'
import type { ModuleCatalogRow } from '../src/core/modules/modules-admin/catalog-row.ts'
import {
  parseModulesApplyArgv,
  planModulesApply,
  planModulesApplyBatch,
  registryPinsAddedOrBumped,
  resolveAllowlistIdsFromFile,
  verifyModulesApplyRegistryPins,
  viewNpmPackageVersion,
  type ModulesApplyAllowlistFile,
  type ModulesApplyStep,
} from './lib/modules-apply.mts'
import { compileExecPlans, runStagedPackApply } from './lib/pack-apply-release.mts'
import { decideServiceSpawn } from './lib/install-update.mts'
import { modulesCheckResultPath } from '../src/core/modules/modules-admin/check-result.ts'
import {
  defaultEnvFilePath,
  DEFAULT_NPM_AUTH_FILE_PATH,
  STARFORGE_SERVICE_USER,
  ensureInstallerUmask,
  serviceUserExecPlans,
  serviceUserRuntimeEnv,
  serviceUserTreePlans,
} from './lib/install-core.mts'
import { guardEnvFile } from './lib/env-file-guard.mts'
import { writeAppSystemdUnitFile } from './lib/install-service.mts'
import { loadEnvForNpmFromFiles } from './lib/install-env.mts'
import { withInstallUpdateLock } from './lib/install-update-lock.mts'
import { assertPackApplyMigrationsExpandOnly } from './lib/migration-expand-only.mts'
import {
  modulesTaskProgressPath,
  writeModulesTaskProgress,
} from './lib/modules-task-progress.mts'

class ModulesApplyFailed extends Error {}

function fail(message: string): never {
  console.error(`FAIL  modules-apply: ${message}`)
  // Throw (do not process.exit) so lock cleanup in withInstallUpdateLock still runs.
  throw new ModulesApplyFailed(message)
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

function readShippedCatalog(rootDir: string): ModuleCatalogRow[] {
  const body = readJsonFile(path.join(rootDir, 'module-catalog.json'))
  if (body == null) return []
  try {
    const raw = JSON.parse(body) as unknown
    return Array.isArray(raw) ? (raw as ModuleCatalogRow[]) : []
  } catch {
    return []
  }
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
  // Same fill as the page: a stale stable row with an empty package still
  // Updates and Removes when this tree's catalog names the package.
  return modulesCatalogForPage(parsed, readShippedCatalog(process.cwd()))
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
    const decision = decideServiceSpawn({
      status: result.status,
      signal: result.signal,
    })
    if (decision.kind === 'ok') return
    if (decision.kind === 'fail') {
      throw new Error(
        `${command} ${args.join(' ')} as ${STARFORGE_SERVICE_USER} failed (${decision.detail})`,
      )
    }
    lastDetail = result.error?.message ?? lastDetail
  }
  throw new Error(`Could not start ${command} as ${STARFORGE_SERVICE_USER}: ${lastDetail}`)
}

function runYieldingToService(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): void {
  ensureServiceUserTree(cwd)
  const runEnv = serviceUserRuntimeEnv(env, cwd)
  let lastDetail = 'systemd-run and nice missing'
  for (const plan of compileExecPlans(command, args)) {
    const result = spawnSync(plan.command, plan.args, {
      cwd,
      stdio: 'inherit',
      shell: false,
      env: runEnv,
    })
    const decision = decideServiceSpawn({
      status: result.status,
      signal: result.signal,
    })
    if (decision.kind === 'ok') return
    if (decision.kind === 'fail') {
      throw new Error(
        `${command} ${args.join(' ')} as ${STARFORGE_SERVICE_USER} failed (${decision.detail})`,
      )
    }
    lastDetail = result.error?.message ?? lastDetail
  }
  throw new Error(
    `Could not start ${command} as ${STARFORGE_SERVICE_USER}: ${lastDetail}`,
  )
}

function runNpm(
  args: string[],
  cwd: string,
  npmEnv: NodeJS.ProcessEnv,
  opts?: { yieldToService?: boolean },
): void {
  if (opts?.yieldToService && isRootProcess() && process.platform !== 'win32') {
    runYieldingToService('npm', args, cwd, npmEnv)
    return
  }
  if (isRootProcess()) {
    runAsStarforge('npm', args, cwd, npmEnv)
    return
  }
  const result = spawnSync('npm', args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: npmEnv,
  })
  const decision = decideServiceSpawn({
    status: result.status,
    signal: result.signal,
  })
  if (decision.kind === 'ok') return
  const detail = decision.kind === 'fail' ? decision.detail : 'exit unknown'
  throw new Error(`npm ${args.join(' ')} failed (${detail})`)
}

function refreshAppUnit(installDir: string, envFilePath: string): void {
  if (process.platform === 'win32') return
  const written = writeAppSystemdUnitFile({
    nodePath: process.execPath,
    installDir,
    envFilePath,
  })
  if (!written.ok) fail(written.detail)
  const reload = spawnSync('systemctl', ['daemon-reload'], {
    stdio: 'inherit',
    shell: false,
    env: process.env,
  })
  if (reload.status !== 0) {
    fail(`systemctl daemon-reload failed (exit ${reload.status ?? 'unknown'})`)
  }
  log(`Rewrote starforge.service to load ${envFilePath}`)
}

function systemctl(verb: 'stop' | 'start' | 'restart', unit: string): void {
  const result = spawnSync('systemctl', [verb, unit], {
    stdio: 'inherit',
    shell: false,
    env: process.env,
  })
  if (result.status !== 0) {
    throw new Error(
      `systemctl ${verb} ${unit} failed (exit ${result.status ?? 'unknown'})`,
    )
  }
}

function serviceUnitFromSteps(steps: readonly ModulesApplyStep[]): string {
  const stop = steps.find((step) => step.phase === 'stop-service')
  const unit = stop?.args.at(-1)?.trim()
  return unit || 'starforge.service'
}

async function main(): Promise<void> {
  ensureInstallerUmask()
  const parsed = parseModulesApplyArgv(process.argv.slice(2))
  if (!parsed.ok) fail(parsed.detail)

  const rootDir = process.cwd()
  const envFilePath =
    process.env.STARFORGE_ENV_FILE?.trim() || defaultEnvFilePath(rootDir)
  const npmAuthFilePath =
    process.env.STARFORGE_NPM_AUTH_FILE?.trim() || DEFAULT_NPM_AUTH_FILE_PATH

  const locked = await withInstallUpdateLock({
    installDir: rootDir,
    run: async () => {
      const guarded = guardEnvFile({ envFilePath })
      if (!guarded.ok) fail(guarded.detail)
      const loaded = loadEnvForNpmFromFiles({
        envFilePath,
        npmAuthFilePath,
      })
      if (!loaded.ok) fail(loaded.detail)
      const npmEnv = loaded.env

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
        'copy-release': 'copy',
        'write-allowlist': 'allowlist',
        'modules-sync': 'sync',
        build: 'build',
        'stop-service': 'stop',
        'db-migrate': 'migrate',
        exchange: 'exchange',
        'start-service': 'start',
      }
      const unit = serviceUnitFromSteps(plan.steps)
      const ran = await runStagedPackApply({
        targetDir: rootDir,
        steps: plan.steps,
        nextAllowlist: plan.nextAllowlist,
        requireInstallIdentity: true,
        progress: {
          rootDir,
          action: progressAction,
          target: progressId,
        },
        beforeRelease: async () => {
          const pins =
            plan.action === 'remove'
              ? []
              : registryPinsAddedOrBumped(allowlistFile, plan.nextAllowlist)
          if (!pins.length) return { ok: true }
          return verifyModulesApplyRegistryPins({
            pins,
            viewPackageVersion: (name, version) =>
              viewNpmPackageVersion(name, version, npmEnv),
          })
        },
        onPhase: (phase) => {
          const key = progressKey[phase]
          if (key) reportPackProgress(rootDir, progressAction, progressId, key)
          log(`step ${phase}`)
        },
        runners: {
          modulesSync: (cwd) => {
            log(`modules:sync as ${STARFORGE_SERVICE_USER} in ${cwd}`)
            runNpm(['run', 'modules:sync'], cwd, npmEnv, { yieldToService: true })
          },
          build: (cwd) => {
            log(`build as ${STARFORGE_SERVICE_USER} in ${cwd}`)
            runNpm(['run', 'build'], cwd, npmEnv, { yieldToService: true })
          },
          migrate: async (cwd) => {
            const connectionString =
              npmEnv.DATABASE_URL ||
              'postgresql://starforge:starforge@127.0.0.1:5432/starforge'
            await assertPackApplyMigrationsExpandOnly({
              rootDir: cwd,
              connectionString,
            })
            log(`db:migrate as ${STARFORGE_SERVICE_USER} in ${cwd}`)
            runNpm(['run', 'db:migrate'], cwd, npmEnv)
          },
          stopService: () => {
            log(`stopping ${unit}`)
            systemctl('stop', unit)
          },
          startService: () => {
            log(`starting ${unit}`)
            refreshAppUnit(rootDir, envFilePath)
            systemctl('start', unit)
          },
          restartService: () => {
            log(`restarting ${unit}`)
            refreshAppUnit(rootDir, envFilePath)
            systemctl('restart', unit)
          },
          applyOwnership: (dir) => {
            ensureServiceUserTree(dir)
          },
          log,
        },
      })
      if (!ran.ok) fail(ran.detail)
      log('done')
    },
  })
  if (!locked.ok) fail(locked.detail)
}

main().catch((err) => {
  if (!(err instanceof ModulesApplyFailed)) {
    console.error(`FAIL  modules-apply: ${err instanceof Error ? err.message : String(err)}`)
  }
  process.exit(1)
})
