/**
 * Settings → Modules pack apply (M5).
 *
 * `install.sh modules apply <install|update|remove> <id>` plans the allowlist
 * write then modules:sync → db:migrate → build → restart. Callers inject
 * runners. One id only. Does not seed, does not create a second owner, does
 * not drop sf_* tables. Uses the instance’s existing module source.
 *
 * Core Update is a separate command (`core-update`) — see
 * `planModulesCoreUpdateSteps` in install-update.mts.
 */

import {
  MODULES_APPLY_SERVICE_UNIT,
  planModulesApply,
  planModulesApplySteps,
  resolveAllowlistIdsFromFile,
  type ModulesApplyAction,
  type ModulesApplyAllowlistFile,
  type ModulesApplyPlan,
  type ModulesApplyPlanOk,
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
import { SYSTEMD_UNIT_NAME } from './install-service.mts'

export {
  MODULES_APPLY_SERVICE_UNIT,
  planModulesApply,
  planModulesApplySteps,
  resolveAllowlistIdsFromFile,
  DEFAULT_HOST_SOCK_PATH,
  executeModulesApplyIfSocketPresent,
  sendHostSockCommand,
  downloadComesBeforeStop,
  planModulesCoreUpdatePostDownload,
  planModulesCoreUpdateSteps,
  planUpdatePreservation,
  SYSTEMD_UNIT_NAME,
}

export type {
  ModulesApplyAction,
  ModulesApplyAllowlistFile,
  ModulesApplyPlan,
  ModulesApplyPlanOk,
  ModulesApplyStep,
  PlanModulesApplyInput,
  HostSockCommand,
  HostSockResult,
  SendHostSockOpts,
  UpdatePreservationPlan,
  UpdateStep,
  ModulesCheckResult,
}

export type ModulesApplyRunners = {
  writeAllowlist: (file: ModulesApplyAllowlistFile) => void | Promise<void>
  runStep: (step: ModulesApplyStep) => void | Promise<void>
}

/**
 * Run a successful pack apply plan with injected runners.
 */
export async function runModulesApplyPlan(
  plan: ModulesApplyPlanOk,
  runners: ModulesApplyRunners,
): Promise<{ ok: true; detail: string } | { ok: false; detail: string }> {
  try {
    await runners.writeAllowlist(plan.nextAllowlist)
    for (const step of plan.steps) {
      await runners.runStep(step)
    }
    return { ok: true, detail: plan.detail }
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    }
  }
}

/**
 * Gate: missing host socket → do not write the allowlist.
 * Used by tests and by any path that must refuse before mutating disk.
 */
export async function runModulesApplyIfSocketPresent(opts: {
  plan: ModulesApplyPlanOk
  runners: ModulesApplyRunners
  socketPath?: string
  socketExists?: (socketPath: string) => boolean
}): Promise<{
  ok: boolean
  wroteAllowlist: boolean
  detail: string
}> {
  const gate = await executeModulesApplyIfSocketPresent({
    socketPath: opts.socketPath,
    socketExists: opts.socketExists,
    writeAllowlist: () => true,
  })
  if (!gate.ok) {
    return { ok: false, wroteAllowlist: false, detail: gate.error }
  }
  const ran = await runModulesApplyPlan(opts.plan, opts.runners)
  if (!ran.ok) {
    return { ok: false, wroteAllowlist: true, detail: ran.detail }
  }
  return { ok: true, wroteAllowlist: true, detail: ran.detail }
}

export function parseModulesApplyArgv(argv: readonly string[]): {
  ok: true
  action: ModulesApplyAction
  id: string
} | { ok: false; detail: string } {
  const action = String(argv[0] ?? '').trim()
  const id = String(argv[1] ?? '').trim()
  if (
    action !== 'install' &&
    action !== 'update' &&
    action !== 'remove'
  ) {
    return {
      ok: false,
      detail: 'Usage: modules apply <install|update|remove> <id>',
    }
  }
  if (!id) {
    return { ok: false, detail: 'Missing module id (one id only).' }
  }
  if (argv.length > 2) {
    return { ok: false, detail: 'Apply accepts exactly one id.' }
  }
  return { ok: true, action, id }
}

/**
 * True when Core update steps download before stop and never call modules:sync.
 */
export function coreUpdateSkipsModulesSync(steps: readonly UpdateStep[]): boolean {
  if (!downloadComesBeforeStop(steps)) return false
  return !steps.some((s) => s.phase === 'modules-sync')
}
