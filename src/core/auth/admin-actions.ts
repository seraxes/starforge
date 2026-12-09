'use server'

import { headers } from 'next/headers'
import { revalidatePath } from '@/core/content/defer-revalidate'
import { APIError } from 'better-auth/api'
import { eq } from 'drizzle-orm'

import { recordAdminAudit, userDisabledAction, userRoleAction } from '@/core/audit'
import { db, sfSessions, sfUsers } from '@/core/db'
import { updateAccountEmail, updateAccountName } from './account-identity'
import { auth } from './index'
import {
  requireAppAdmin,
  setUserDisabled,
  setUserRole,
  userIsAppAdmin,
} from './admin'
import { isAppRole, isStaffAppRole, type AppRole } from './permissions'
import { decideSetAppUserRole } from './role-assign'

export type AdminActionState = {
  error?: string
  ok?: boolean
  /** Persisted role after a successful set-role action (keeps the select in sync). */
  role?: AppRole
}

function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof APIError) {
    return error.message || fallback
  }
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string' && message.trim()) return message
  }
  if (error instanceof Error && error.message) return error.message
  return fallback
}

async function revokeSessionsForUser(userId: string) {
  await db.delete(sfSessions).where(eq(sfSessions.userId, userId))
}

export async function setAppUserRoleAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const adminSession = await requireAppAdmin()
  if (!adminSession) {
    return { error: 'Sign in as a Starforge app admin to manage users.' }
  }

  const userId = String(formData.get('userId') ?? '').trim()
  const roleRaw = String(formData.get('role') ?? '').trim()
  if (!userId || !isAppRole(roleRaw)) {
    return { error: 'Pick a valid user and role (developer, admin, or member).' }
  }
  const role: AppRole = roleRaw

  const [target] = await db
    .select({ id: sfUsers.id, email: sfUsers.email, role: sfUsers.role })
    .from(sfUsers)
    .where(eq(sfUsers.id, userId))
    .limit(1)

  if (!target) {
    return { error: 'User not found.' }
  }

  const decision = decideSetAppUserRole({
    actor: adminSession.user,
    target,
    role,
  })
  if (!decision.ok) {
    return { error: decision.error }
  }

  try {
    // Prefer Better Auth admin API when the caller has plugin admin rights.
    await auth.api.setRole({
      body: { userId, role },
      headers: await headers(),
    })
    // Better Auth setRole does not touch cms_access — grant CMS for staff.
    if (isStaffAppRole(role)) {
      await setUserRole(userId, role)
    }
  } catch {
    // Fallback for bootstrap-email admins whose DB role may lag until promote runs.
    await setUserRole(userId, role)
  }

  const roleActionKey = userRoleAction(role)
  if (roleActionKey) {
    await recordAdminAudit({
      actorId: adminSession.user.id,
      action: roleActionKey,
      target: { type: 'user', id: userId },
    })
  }

  revalidatePath('/admin/users')
  revalidatePath(`/admin/users/${userId}`)
  revalidatePath('/admin/cms')
  return { ok: true, role }
}

export async function setAppUserDisabledAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const adminSession = await requireAppAdmin()
  if (!adminSession) {
    return { error: 'Sign in as a Starforge app admin to manage users.' }
  }

  const userId = String(formData.get('userId') ?? '').trim()
  const disabled = String(formData.get('disabled') ?? '') === 'true'
  const reason = String(formData.get('reason') ?? 'Disabled by admin').trim() || 'Disabled by admin'

  if (!userId) {
    return { error: 'Missing user id.' }
  }

  if (userId === adminSession.user.id && disabled) {
    return { error: 'You cannot disable your own account.' }
  }

  const [target] = await db
    .select({
      id: sfUsers.id,
      email: sfUsers.email,
      role: sfUsers.role,
      banned: sfUsers.banned,
    })
    .from(sfUsers)
    .where(eq(sfUsers.id, userId))
    .limit(1)

  if (!target) {
    return { error: 'User not found.' }
  }

  if (disabled && userIsAppAdmin(target) && target.id !== adminSession.user.id) {
    // Allow disabling other admins — intentional for local ops — but keep a clear trail.
  }

  try {
    if (disabled) {
      await auth.api.banUser({
        body: { userId, banReason: reason },
        headers: await headers(),
      })
    } else {
      await auth.api.unbanUser({
        body: { userId },
        headers: await headers(),
      })
    }
  } catch (error) {
    // Fallback path: direct Drizzle update + session revoke.
    const updated = await setUserDisabled(userId, disabled, reason)
    if (!updated) {
      return { error: toErrorMessage(error, 'Could not update user.') }
    }
    if (disabled) {
      await revokeSessionsForUser(userId)
    }
  }

  await recordAdminAudit({
    actorId: adminSession.user.id,
    action: userDisabledAction(disabled),
    target: { type: 'user', id: userId },
  })

  revalidatePath('/admin/users')
  revalidatePath(`/admin/users/${userId}`)
  return { ok: true }
}

/** Admin edits Core account email + real name (`sf_users`). */
export async function updateAppUserIdentityAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const adminSession = await requireAppAdmin()
  if (!adminSession) {
    return { error: 'Sign in as a Starforge app admin to manage users.' }
  }

  const userId = String(formData.get('userId') ?? '').trim()
  if (!userId) return { error: 'Missing user id.' }

  const nameResult = await updateAccountName(userId, formData.get('name'))
  if (!nameResult.ok) return { error: nameResult.error }

  const emailResult = await updateAccountEmail(userId, formData.get('email'), {
    required: true,
  })
  if (!emailResult.ok) return { error: emailResult.error }

  revalidatePath('/admin/users')
  revalidatePath(`/admin/users/${userId}`)
  return { ok: true }
}
