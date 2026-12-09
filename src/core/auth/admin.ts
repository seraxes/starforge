import { eq } from 'drizzle-orm'

import { db, sfUsers } from '@/core/db'
import { setCoreUserCmsAccess } from '@/core/cms-bridge'
import { getBootstrapAdminEmails, emailIsBootstrapAdmin } from './bootstrap-admins'
import {
  emptyDeveloperAdminEmailsGrantAllAdmins,
  emailIsDeveloperAdminEmail,
  getDeveloperAdminEmails,
  userIsDeveloperAdmin,
} from './developer-admin'
import { getAdminSession } from './admin-session'
import {
  DEFAULT_APP_ROLE,
  isStaffAppRole,
  normalizeAppRole,
  type AppRole,
} from './permissions'

export { getBootstrapAdminEmails, emailIsBootstrapAdmin }
export {
  emptyDeveloperAdminEmailsGrantAllAdmins,
  emailIsDeveloperAdminEmail,
  getDeveloperAdminEmails,
  userIsDeveloperAdmin,
}

export function roleFromUser(user: { role?: string | null } | null | undefined): AppRole {
  return normalizeAppRole(user?.role)
}

export function userIsAppAdmin(user: { role?: string | null; email?: string | null } | null | undefined): boolean {
  if (!user) return false
  if (isStaffAppRole(roleFromUser(user))) return true
  if (user.email && emailIsBootstrapAdmin(user.email)) return true
  // Developer-list emails are staff even before the session role refreshes after promote.
  if (user.email && emailIsDeveloperAdminEmail(user.email)) return true
  return false
}

/** Current session must be developer-admin; otherwise `null`. */
export async function requireDeveloperAdmin() {
  const session = await requireAppAdmin()
  if (!session?.user) return null
  if (!userIsDeveloperAdmin(session.user)) return null
  return session
}

async function grantAdminCmsAccess(userId: string) {
  // Global admins / developers get CMS access by default (provisions Payload stub).
  await setCoreUserCmsAccess(userId, true)
}

function bootstrapDesiredRole(email: string): AppRole | null {
  if (emailIsDeveloperAdminEmail(email)) return 'developer'
  if (emailIsBootstrapAdmin(email)) return 'admin'
  return null
}

/**
 * If the signed-in email is on the developer or admin bootstrap lists, persist
 * the matching staff role (+ cms_access) on this request (idempotent).
 * Developer list wins over admin-only list.
 */
export async function promoteSessionUserIfBootstrapAdmin(user: {
  id: string
  email?: string | null
  role?: string | null
} | null | undefined): Promise<boolean> {
  if (!user?.id || !user.email) {
    return false
  }
  const desired = bootstrapDesiredRole(user.email)
  if (!desired) return false
  if (normalizeAppRole(user.role) !== desired) {
    await db
      .update(sfUsers)
      .set({
        role: desired,
        cmsAccess: true,
        updatedAt: new Date(),
      })
      .where(eq(sfUsers.id, user.id))
  }
  await grantAdminCmsAccess(user.id)
  return true
}

/** Current session must be a core app admin; otherwise `null`. */
export async function requireAppAdmin() {
  // Backend cookie only — public sign-out must not clear staff admin rights.
  const session = await getAdminSession()
  if (!session?.user) return null
  await promoteSessionUserIfBootstrapAdmin(session.user)
  if (!userIsAppAdmin(session.user)) return null
  return session
}

/** Promote matching emails to admin / developer (idempotent). Used by seed + signup hook. */
export async function promoteBootstrapAdminsByEmail(emails?: string[]) {
  const adminList = new Set((emails ?? getBootstrapAdminEmails()).map((e) => e.toLowerCase()))
  const developerList = new Set(getDeveloperAdminEmails())
  if (adminList.size === 0 && developerList.size === 0) {
    return { promoted: [] as string[] }
  }

  const all = await db
    .select({ id: sfUsers.id, email: sfUsers.email, role: sfUsers.role })
    .from(sfUsers)
  const promoted: string[] = []

  for (const row of all) {
    const email = row.email.toLowerCase()
    const desired = developerList.has(email)
      ? 'developer'
      : adminList.has(email)
        ? 'admin'
        : null
    if (!desired) continue
    if (normalizeAppRole(row.role) !== desired) {
      await db
        .update(sfUsers)
        .set({
          role: desired,
          cmsAccess: true,
          updatedAt: new Date(),
        })
        .where(eq(sfUsers.id, row.id))
    }
    await grantAdminCmsAccess(row.id)
    promoted.push(row.email)
  }

  return { promoted }
}

export async function setUserRole(userId: string, role: AppRole) {
  const [row] = await db
    .update(sfUsers)
    .set({
      role,
      // Staff get CMS access by default; demoting to member leaves the toggle as-is
      // so an editor-member can keep content access until an admin turns it off.
      ...(isStaffAppRole(role) ? { cmsAccess: true } : {}),
      updatedAt: new Date(),
    })
    .where(eq(sfUsers.id, userId))
    .returning({
      id: sfUsers.id,
      email: sfUsers.email,
      role: sfUsers.role,
      cmsAccess: sfUsers.cmsAccess,
    })

  if (row && isStaffAppRole(role)) {
    await grantAdminCmsAccess(row.id)
  }

  return row ?? null
}

export async function setUserDisabled(
  userId: string,
  disabled: boolean,
  reason = 'Disabled by admin',
) {
  const [row] = await db
    .update(sfUsers)
    .set(
      disabled
        ? {
            banned: true,
            banReason: reason,
            banExpires: null,
            updatedAt: new Date(),
          }
        : {
            banned: false,
            banReason: null,
            banExpires: null,
            updatedAt: new Date(),
          },
    )
    .where(eq(sfUsers.id, userId))
    .returning({
      id: sfUsers.id,
      email: sfUsers.email,
      banned: sfUsers.banned,
      banReason: sfUsers.banReason,
    })

  return row ?? null
}

export { DEFAULT_APP_ROLE }
