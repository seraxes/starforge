/**
 * Settings → Modules pack apply (M5).
 *
 * `install.sh modules apply <install|update|remove> <id>` plans the allowlist
 * body, then the release-tree steps in `planModulesApplySteps`. The CLI runs
 * those steps through `runStagedPackApply` (copy, write the allowlist only
 * in `.release`, sync, build, stop, migrate, exchange including the
 * allowlist, start). Callers inject runners. One id only. Does not seed,
 * does not create a second owner, does not drop sf_* tables. Loads
 * /etc/starforge/starforge.env and the npm token the same way update does
 * (STARFORGE_MODULE_SOURCE=registry). After a plan that would write new or
 * bumped @seraxes/module-* pins, runs npm view on each pin before any
 * release copy (Consent skipped; Remove skips view).
 *
 * Core Update is a separate command (`core-update`) — see
 * `planModulesCoreUpdateSteps` in install-update.mts.
 */

import { spawnSync } from 'node:child_process'

import {
  MODULES_APPLY_SERVICE_UNIT,
  planModulesApply,
  planModulesApplyBatch,
  planModulesApplySteps,
  registryPinsAddedOrBumped,
  resolveAllowlistIdsFromFile,
  type ModulesApplyAction,
  type ModulesApplyAllowlistFile,
  type ModulesApplyPlan,
  type ModulesApplyPlanOk,
  type ModulesApplyRegistryPin,
  type ModulesApplyStep,
  type PlanModulesApplyInput,
} from '../../src/core/modules/modules-admin/apply-plan.ts'
import {
  DEFAULT_HOST_SOCK_PATH,
  executeModulesApplyIfSocketPresent,
  sendHostSockCommand,
  type HostSockCommand,
  type HostSockResult,
  type SendHostSockOpts,
} from '../../src/core/modules/modules-admin/host-sock.ts'
import type { ModulesCheckResult } from '../../src/core/modules/modules-admin/check-result.ts'
import {
  downloadComesBeforeStop,
  planModulesCoreUpdatePostDownload,
  planModulesCoreUpdateSteps,
  planUpdatePreservation,
  type UpdatePreservationPlan,
  type UpdateStep,
} from './install-update.mts'
import {
  acquireUpdateLock,
  withInstallUpdateLock,
  type AcquireUpdateLockResult,
} from './install-update-lock.mts'
import { SYSTEMD_UNIT_NAME } from './install-service.mts'

export {
  MODULES_APPLY_SERVICE_UNIT,
  planModulesApply,
  planModulesApplyBatch,
  planModulesApplySteps,
  registryPinsAddedOrBumped,
  resolveAllowlistIdsFromFile,
  DEFAULT_HOST_SOCK_PATH,
  executeModulesApplyIfSocketPresent,
  sendHostSockCommand,
  downloadComesBeforeStop,
  planModulesCoreUpdatePostDownload,
  planModulesCoreUpdateSteps,
  planUpdatePreservation,
  SYSTEMD_UNIT_NAME,
  acquireUpdateLock,
  withInstallUpdateLock,
}

export type {
  ModulesApplyAction,
  ModulesApplyAllowlistFile,
  ModulesApplyPlan,
  ModulesApplyPlanOk,
  ModulesApplyRegistryPin,
  ModulesApplyStep,
  PlanModulesApplyInput,
  HostSockCommand,
  HostSockResult,
  SendHostSockOpts,
  UpdatePreservationPlan,
  UpdateStep,
  ModulesCheckResult,
  AcquireUpdateLockResult,
}

export type ModulesApplyRunners = {
  /** Current starforge.modules.json bytes before write (for rollback). */
  snapshotAllowlist: () => string | Buffer
  writeAllowlist: (file: ModulesApplyAllowlistFile) => void | Promise<void>
  /** Restore the pre-write snapshot after a later step throws. */
  restoreAllowlist: (snapshot: string | Buffer) => void | Promise<void>
  runStep: (step: ModulesApplyStep) => void | Promise<void>
}

/** Injected in tests. Returns the version printed by `npm view name@version version`. */
export type NpmPackageVersionViewer = (
  name: string,
  version: string,
) => string | Promise<string>

export type RunModulesApplyPlanOpts = {
  /** Allowlist before write — used to detect new / bumped pins. */
  previousAllowlist: ModulesApplyAllowlistFile
  /**
   * Registry pin check. Required when the plan adds or bumps pins.
   * Unit tests inject a stub; the CLI passes `viewNpmPackageVersion`.
   */
  viewPackageVersion?: NpmPackageVersionViewer
}

/**
 * Live `npm view <name>@<version> version`. The printed version must equal the pin.
 */
export function viewNpmPackageVersion(
  name: string,
  version: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const spec = `${name}@${version}`
  const result = spawnSync('npm', ['view', spec, 'version'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env,
  })
  if (result.status !== 0) {
    const detail =
      (typeof result.stderr === 'string' && result.stderr.trim()) ||
      (typeof result.stdout === 'string' && result.stdout.trim()) ||
      result.error?.message ||
      `exit ${result.status ?? 'unknown'}`
    throw new Error(`npm view ${spec} version failed: ${detail}`)
  }
  const printed = String(result.stdout ?? '')
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .at(-1)
    ?.trim()
  if (!printed) {
    throw new Error(`npm view ${spec} version returned an empty version`)
  }
  return printed
}

export async function verifyModulesApplyRegistryPins(opts: {
  pins: readonly ModulesApplyRegistryPin[]
  viewPackageVersion: NpmPackageVersionViewer
}): Promise<{ ok: true } | { ok: false; detail: string }> {
  for (const pin of opts.pins) {
    try {
      const printed = String(
        await opts.viewPackageVersion(pin.name, pin.version),
      ).trim()
      if (printed !== pin.version) {
        return {
          ok: false,
          detail: `Refusing allowlist write: npm view ${pin.name}@${pin.version} printed ${printed || '(empty)'}`,
        }
      }
    } catch (err) {
      return {
        ok: false,
        detail:
          err instanceof Error
            ? err.message
            : `npm view ${pin.name}@${pin.version} failed: ${String(err)}`,
      }
    }
  }
  return { ok: true }
}

/**
 * Run a successful pack apply plan with injected runners.
 * Snapshots the allowlist before write; restores those bytes if a step throws.
 * When Install / Update would write new or bumped pins, verifies each via
 * npm view (injected) before writeAllowlist. Remove skips the view.
 */
export async function runModulesApplyPlan(
  plan: ModulesApplyPlanOk,
  runners: ModulesApplyRunners,
  opts: RunModulesApplyPlanOpts,
): Promise<
  | { ok: true; detail: string; restoredAllowlist: false }
  | { ok: false; detail: string; restoredAllowlist: boolean }
> {
  const pins =
    plan.action === 'remove'
      ? []
      : registryPinsAddedOrBumped(opts.previousAllowlist, plan.nextAllowlist)

  if (pins.length > 0) {
    if (!opts.viewPackageVersion) {
      return {
        ok: false,
        detail:
          'Refusing allowlist write: registry pin viewer is required before writing new pins',
        restoredAllowlist: false,
      }
    }
    const verified = await verifyModulesApplyRegistryPins({
      pins,
      viewPackageVersion: opts.viewPackageVersion,
    })
    if (!verified.ok) {
      return { ok: false, detail: verified.detail, restoredAllowlist: false }
    }
  }

  const snapshot = runners.snapshotAllowlist()
  let wrote = false
  try {
    await runners.writeAllowlist(plan.nextAllowlist)
    wrote = true
    for (const step of plan.steps) {
      await runners.runStep(step)
    }
    return { ok: true, detail: plan.detail, restoredAllowlist: false }
  } catch (err) {
    let restoredAllowlist = false
    if (wrote) {
      try {
        await runners.restoreAllowlist(snapshot)
        restoredAllowlist = true
      } catch {
        /* keep the step error as the primary detail */
      }
    }
    return {
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
      restoredAllowlist,
    }
  }
}

/**
 * Gate: missing host socket → do not write the allowlist.
 * When installDir is set, takes the shared update lock first.
 * Used by tests and by any path that must refuse before mutating disk.
 */
export async function runModulesApplyIfSocketPresent(opts: {
  plan: ModulesApplyPlanOk
  runners: ModulesApplyRunners
  previousAllowlist: ModulesApplyAllowlistFile
  viewPackageVersion?: NpmPackageVersionViewer
  socketPath?: string
  socketExists?: (socketPath: string) => boolean
  /** When set, refuse with "another update is running" if the lock is held. */
  installDir?: string
  acquireLock?: (
    lockPath: string,
  ) => AcquireUpdateLockResult | Promise<AcquireUpdateLockResult>
}): Promise<{
  ok: boolean
  wroteAllowlist: boolean
  detail: string
}> {
  const runBody = async (): Promise<{
    ok: boolean
    wroteAllowlist: boolean
    detail: string
  }> => {
    const gate = await executeModulesApplyIfSocketPresent({
      socketPath: opts.socketPath,
      socketExists: opts.socketExists,
      writeAllowlist: () => true,
    })
    if (!gate.ok) {
      return { ok: false, wroteAllowlist: false, detail: gate.error }
    }
    const ran = await runModulesApplyPlan(opts.plan, opts.runners, {
      previousAllowlist: opts.previousAllowlist,
      viewPackageVersion: opts.viewPackageVersion,
    })
    if (!ran.ok) {
      return {
        ok: false,
        wroteAllowlist: ran.restoredAllowlist ? false : true,
        detail: ran.detail,
      }
    }
    return { ok: true, wroteAllowlist: true, detail: ran.detail }
  }

  if (!opts.installDir) {
    return runBody()
  }

  const locked = await withInstallUpdateLock({
    installDir: opts.installDir,
    acquire: opts.acquireLock,
    run: runBody,
  })
  if (!locked.ok) {
    return { ok: false, wroteAllowlist: false, detail: locked.detail }
  }
  return locked.value
}

export function parseModulesApplyArgv(argv: readonly string[]): {
  ok: true
  action: ModulesApplyAction | 'batch'
  id: string
  ids: string[]
} | { ok: false; detail: string } {
  const action = String(argv[0] ?? '').trim()
  if (action === 'batch') {
    const ids = argv
      .slice(1)
      .map((entry) => entry.trim())
      .filter(Boolean)
    if (!ids.length) {
      return { ok: false, detail: 'Batch apply needs at least one module id.' }
    }
    return { ok: true, action: 'batch', id: 'batch', ids }
  }
  const id = String(argv[1] ?? '').trim()
  if (
    action !== 'install' &&
    action !== 'update' &&
    action !== 'remove'
  ) {
    return {
      ok: false,
      detail: 'Usage: modules apply <install|update|remove> <id> | modules apply batch <id>...',
    }
  }
  if (!id) {
    return { ok: false, detail: 'Missing module id (one id only).' }
  }
  if (argv.length > 2) {
    return { ok: false, detail: 'Apply accepts exactly one id.' }
  }
  return { ok: true, action, id, ids: [id] }
}

/**
 * True when Core update steps download before stop and never call modules:sync.
 */
export function coreUpdateSkipsModulesSync(steps: readonly UpdateStep[]): boolean {
  if (!downloadComesBeforeStop(steps)) return false
  return !steps.some((s) => s.phase === 'modules-sync')
}
