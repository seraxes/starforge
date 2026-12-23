'use server'

import { revalidatePath } from '@/core/content/defer-revalidate'

import { environmentSaveAudit, recordAdminAudit } from '@/core/audit'
import { requireDeveloperAdmin } from '@/core/auth/admin'

import { ENV_EDITOR_FIELDS, ENV_EDITOR_KEY_SET } from './catalog'
import {
  clearEnvEditorGateCookie,
  requireEnvEditorGate,
  setEnvEditorGateCookie,
  verifyDeveloperAdminPassword,
} from './gate'
import { saveEnvOverlay } from './store'

export type EnvEditorGateActionState = {
  error?: string
  ok?: boolean
  expiresAt?: number
}

export type EnvEditorSaveActionState = {
  error?: string
  ok?: boolean
  changedKeys?: string[]
  message?: string
}

export type EnvEditorLockActionState = {
  error?: string
  ok?: boolean
}

export async function unlockEnvEditorAction(
  _prev: EnvEditorGateActionState,
  formData: FormData,
): Promise<EnvEditorGateActionState> {
  const admin = await requireDeveloperAdmin()
  if (!admin?.user) {
    return {
      error:
        'Developer-admin only. Add your email to STARFORGE_DEVELOPER_ADMIN_EMAILS (empty list grants nobody in production).',
    }
  }

  const password = String(formData.get('password') ?? '')
  const verified = await verifyDeveloperAdminPassword(password)
  if (!verified.ok) {
    return { error: verified.error }
  }

  const gate = await setEnvEditorGateCookie(verified.userId)
  if (!gate.ok) {
    return { error: gate.error }
  }
  revalidatePath('/admin/site-chrome/environment')
  return { ok: true, expiresAt: gate.expiresAt }
}

export async function lockEnvEditorAction(
  _prev: EnvEditorLockActionState,
  _formData: FormData,
): Promise<EnvEditorLockActionState> {
  const admin = await requireDeveloperAdmin()
  if (!admin?.user) {
    return { error: 'Not authorized.' }
  }
  await clearEnvEditorGateCookie()
  revalidatePath('/admin/site-chrome/environment')
  return { ok: true }
}

export async function saveEnvEditorAction(
  _prev: EnvEditorSaveActionState,
  formData: FormData,
): Promise<EnvEditorSaveActionState> {
  const gate = await requireEnvEditorGate()
  if (!gate.ok) {
    return { error: gate.error }
  }

  const values: Record<string, string> = {}
  for (const field of ENV_EDITOR_FIELDS) {
    if (!ENV_EDITOR_KEY_SET.has(field.key)) continue
    const raw = formData.get(`env.${field.key}`)
    if (typeof raw !== 'string') continue
    values[field.key] = raw
  }

  let result
  try {
    result = await saveEnvOverlay({ values })
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'write failed'
    return { error: `Could not write the Environment file: ${detail}` }
  }
  if (!result.ok) {
    return { error: result.error }
  }

  const saved = environmentSaveAudit()
  try {
    await recordAdminAudit({
      actorId: gate.userId,
      action: saved.action,
      target: saved.target,
    })
  } catch {
    // File write already succeeded. Audit must not take the save down.
  }

  revalidatePath('/admin/site-chrome/environment')
  revalidatePath('/admin/site-chrome')

  const count = result.changedKeys.length
  const fileName = result.overlayPath.split(/[/\\]/).pop() || '.env'
  return {
    ok: true,
    changedKeys: result.changedKeys,
    message:
      count === 0
        ? 'No changes written. Restart is still required only after a real write.'
        : `Wrote ${count} key${count === 1 ? '' : 's'} to ${fileName}. Restart next dev / the Node process for Next to reload env (including NEXT_PUBLIC_*).`,
  }
}
