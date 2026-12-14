'use server'

import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { recordAdminAudit } from '@/core/audit'
import { revalidatePath } from '@/core/content/defer-revalidate'
import { getAdminSession } from '@/core/auth/admin-session'
import { userIsAppAdmin } from '@/core/auth/admin'

import { planModulesCheckNowArgv } from './check-argv'
import { resolveCheckNowRunner } from './check-now-runner'
import {
  sendHostSockCommand,
  type HostSockCommand,
} from './host-sock'
import {
  loadModulesAdminPageData,
  readModulesCheckResultFromDisk,
  resolveModulesCheckResultPath,
} from './load'
import { checkModulesRowConfirm } from './row-confirm'
import { applyModulesTaskProgressAudit } from './task-progress-audit'
import {
  parseModulesTaskProgress,
  type ModulesTaskProgress,
} from './task-progress'
import {
  buildModulesAdminView,
  modulesCheckPresentedError,
  type ModulesAdminView,
} from './view-model'

export type ModulesAdminActionState = {
  error?: string
  ok?: boolean
  /** Host accepted the command; install.sh may still be running. */
  accepted?: boolean
  /** Last check time after Check now (ISO). */
  checkedAt?: string
  /** Check error from the result file after Check now. */
  checkError?: string | null
  /**
   * Rebuilt Modules list after Check now — client applies without waiting on
   * router.refresh / hard reload.
   */
  view?: ModulesAdminView
}

async function requireModulesAppAdmin(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  const session = await getAdminSession()
  if (!session?.user || !userIsAppAdmin(session.user)) {
    return {
      ok: false,
      error: 'App admin required for Modules install actions.',
    }
  }
  const userId = String(session.user.id ?? '').trim()
  if (!userId) {
    return {
      ok: false,
      error: 'App admin required for Modules install actions.',
    }
  }
  return { ok: true, userId }
}

function modulesTaskProgressPath(): string {
  return path.join(process.cwd(), '.starforge', 'modules-progress.json')
}

function markModulesTaskProgressAudited(
  progress: ModulesTaskProgress,
): void {
  const filePath = modulesTaskProgressPath()
  const next: ModulesTaskProgress = {
    ...progress,
    audited: true,
    at: new Date().toISOString(),
  }
  writeFileSync(filePath, `${JSON.stringify(next)}\n`, 'utf8')
}

/**
 * Latest Install / Update line written by the host helper / install.sh.
 * When state is done for this admin and not yet audited, appends one
 * sf_admin_audit row and marks the file audited.
 */
export async function readModulesTaskProgress(): Promise<ModulesTaskProgress | null> {
  const gate = await requireModulesAppAdmin()
  if (!gate.ok) return null
  const filePath = modulesTaskProgressPath()
  try {
    if (!existsSync(filePath)) return null
    const progress = parseModulesTaskProgress(readFileSync(filePath, 'utf8'))
    if (!progress) return null

    const audited = await applyModulesTaskProgressAudit({
      progress,
      userId: gate.userId,
      record: recordAdminAudit,
      markAudited: markModulesTaskProgressAudited,
    })
    return audited.progress
  } catch {
    return null
  }
}

/**
 * Check now — runs the M2 command (`planModulesCheckNowArgv` / modules:check).
 * Does not change the allowlist, does not sync, does not download Core.
 */
export async function modulesCheckNowAction(
  _prev: ModulesAdminActionState,
  _formData: FormData,
): Promise<ModulesAdminActionState> {
  const gate = await requireModulesAppAdmin()
  if (!gate.ok) return { error: gate.error }

  const command = planModulesCheckNowArgv({
    workingDirectory: process.cwd(),
  })
  const runner = resolveCheckNowRunner()
  const ran = await runner(command)
  const resultPath = resolveModulesCheckResultPath()
  const result = readModulesCheckResultFromDisk(resultPath)
  revalidatePath('/admin/settings')

  const page = loadModulesAdminPageData()
  const view = buildModulesAdminView({
    plan: page.plan,
    check: page.check,
    allowlist: page.allowlist,
  })

  if (!ran.ok) {
    const detail = modulesCheckPresentedError({
      spawnError: ran.error,
      resultError: result?.error,
    })
    const checkedAt =
      result?.checkedAt && result.checkedAt !== new Date(0).toISOString()
        ? result.checkedAt
        : new Date().toISOString()
    return {
      checkedAt,
      checkError: detail,
      view: {
        ...view,
        checkedAt,
        checkError: detail,
        hasChecked: true,
      },
    }
  }

  if (!result) {
    const checkedAt = new Date().toISOString()
    const detail = 'Check finished but no result file was found.'
    return {
      checkedAt,
      checkError: detail,
      view: {
        ...view,
        checkedAt,
        checkError: detail,
        hasChecked: true,
      },
    }
  }
  return {
    ok: true,
    checkedAt: result.checkedAt,
    checkError: result.error,
    view,
  }
}

async function sendToHost(
  command: HostSockCommand,
): Promise<{ ok: true; accepted?: true } | { ok: false; error: string }> {
  return sendHostSockCommand(command)
}

/**
 * Install / Update / Remove / Core update.
 * Re-checks app admin, then sends `modules-apply` or `core-update` (with
 * actor id) to `/run/starforge/host.sock`. Does not call systemctl. Does not
 * write the allowlist in this process — a missing socket stops without
 * writing. On `{ accepted: true }` returns immediately and does not write
 * an audit row; the page polls progress until done / failed. Remove and
 * Core Update require typed `modulesConfirm` before the socket send.
 */
export async function modulesRowAction(
  _prev: ModulesAdminActionState,
  formData: FormData,
): Promise<ModulesAdminActionState> {
  const gate = await requireModulesAppAdmin()
  if (!gate.ok) return { error: gate.error }

  const action = String(formData.get('modulesAction') ?? '').trim()
  const moduleId = String(formData.get('moduleId') ?? '').trim()
  const confirm = String(formData.get('modulesConfirm') ?? '')

  if (action === 'core-update') {
    const confirmed = checkModulesRowConfirm({
      action: 'core-update',
      confirm,
    })
    if (!confirmed.ok) return { error: confirmed.error }

    const ran = await sendToHost({
      cmd: 'core-update',
      actorId: gate.userId,
    })
    revalidatePath('/admin/settings')
    if (!ran.ok) return { error: ran.error }
    return { ok: true, accepted: true }
  }

  if (action === 'batch') {
    const ids = formData
      .getAll('moduleIds')
      .map((entry) => String(entry).trim())
      .filter(Boolean)
    if (!ids.length) return { error: 'Select at least one module.' }
    const ran = await sendToHost({
      cmd: 'modules-apply',
      action: 'batch',
      ids,
      actorId: gate.userId,
    })
    revalidatePath('/admin/settings')
    if (!ran.ok) return { error: ran.error }
    return { ok: true, accepted: true }
  }

  if (!moduleId) {
    return { error: 'Missing module id.' }
  }
  if (action !== 'install' && action !== 'update' && action !== 'remove') {
    return { error: 'Unknown modules action.' }
  }

  const confirmed = checkModulesRowConfirm({
    action,
    moduleId,
    confirm,
  })
  if (!confirmed.ok) return { error: confirmed.error }

  const ran = await sendToHost({
    cmd: 'modules-apply',
    action,
    id: moduleId,
    actorId: gate.userId,
  })
  revalidatePath('/admin/settings')
  if (!ran.ok) return { error: ran.error }
  return { ok: true, accepted: true }
}
