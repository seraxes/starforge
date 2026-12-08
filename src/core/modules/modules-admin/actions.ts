'use server'

import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'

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
  readModulesCheckResultFromDisk,
  resolveModulesCheckResultPath,
} from './load'
import {
  parseModulesTaskProgress,
  type ModulesTaskProgress,
} from './task-progress'

export type ModulesAdminActionState = {
  error?: string
  ok?: boolean
  /** Last check time after Check now (ISO). */
  checkedAt?: string
  /** Check error from the result file after Check now. */
  checkError?: string | null
}

async function requireModulesAppAdmin(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  const session = await getAdminSession()
  if (!session?.user || !userIsAppAdmin(session.user)) {
    return {
      ok: false,
      error: 'App admin required for Modules install actions.',
    }
  }
  return { ok: true }
}

/** Latest Install / Update line written by the host helper. */
export async function readModulesTaskProgress(): Promise<ModulesTaskProgress | null> {
  const gate = await requireModulesAppAdmin()
  if (!gate.ok) return null
  const filePath = path.join(process.cwd(), '.starforge', 'modules-progress.json')
  try {
    if (!existsSync(filePath)) return null
    return parseModulesTaskProgress(readFileSync(filePath, 'utf8'))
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

  if (!ran.ok) {
    return {
      error: ran.error,
      checkedAt: result?.checkedAt,
      checkError: result?.error ?? ran.error,
    }
  }

  if (!result) {
    return {
      ok: true,
      checkedAt: new Date().toISOString(),
      checkError: 'Check finished but no result file was found.',
    }
  }
  return {
    ok: true,
    checkedAt: result.checkedAt,
    checkError: result.error,
    ...(result.error ? { error: result.error } : {}),
  }
}

async function sendToHost(
  command: HostSockCommand,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return sendHostSockCommand(command)
}

/**
 * Install / Update / Remove / Core update.
 * Re-checks app admin, then sends `modules-apply` or `core-update` to
 * `/run/starforge/host.sock`. Does not call systemctl. Does not write the
 * allowlist in this process — a missing socket stops without writing.
 */
export async function modulesRowAction(
  _prev: ModulesAdminActionState,
  formData: FormData,
): Promise<ModulesAdminActionState> {
  const gate = await requireModulesAppAdmin()
  if (!gate.ok) return { error: gate.error }

  const action = String(formData.get('modulesAction') ?? '').trim()
  const moduleId = String(formData.get('moduleId') ?? '').trim()

  if (action === 'core-update') {
    const ran = await sendToHost({ cmd: 'core-update' })
    revalidatePath('/admin/settings')
    if (!ran.ok) return { error: ran.error }
    return { ok: true }
  }

  if (!moduleId) {
    return { error: 'Missing module id.' }
  }
  if (action !== 'install' && action !== 'update' && action !== 'remove') {
    return { error: 'Unknown modules action.' }
  }

  const ran = await sendToHost({
    cmd: 'modules-apply',
    action,
    id: moduleId,
  })
  revalidatePath('/admin/settings')
  if (!ran.ok) return { error: ran.error }
  return { ok: true }
}
