import { createAccessControl } from 'better-auth/plugins/access'
import { adminAc, defaultStatements, userAc } from 'better-auth/plugins/admin/access'

/**
 * Starforge app roles (core `sf_users`, not Payload CMS editors).
 *
 * - `developer` — fullest access (full backend + Environment / script fields).
 * - `admin` — full backend; not Environment.
 * - `member` — default product user (Better Auth defaultRole).
 */
export const APP_ROLES = ['admin', 'developer', 'member'] as const
export type AppRole = (typeof APP_ROLES)[number]

export const DEFAULT_APP_ROLE: AppRole = 'member'

const statement = {
  ...defaultStatements,
} as const

export const ac = createAccessControl(statement)

export const admin = ac.newRole({
  ...adminAc.statements,
})

/** Same Better Auth admin statements as `admin`; env gate is Starforge-side. */
export const developer = ac.newRole({
  ...adminAc.statements,
})

export const member = ac.newRole({
  ...userAc.statements,
})

export const appRoles = {
  admin,
  developer,
  member,
} as const

export function isAppRole(value: unknown): value is AppRole {
  return value === 'admin' || value === 'developer' || value === 'member'
}

/** Staff roles that may enter `/admin` and pass ownership bypass. */
export function isStaffAppRole(role: AppRole): boolean {
  return role === 'admin' || role === 'developer'
}

export function normalizeAppRole(value: unknown): AppRole {
  if (value === 'developer') return 'developer'
  if (value === 'admin') return 'admin'
  // Treat legacy Better Auth default `user` as member.
  if (value === 'user' || value === 'member' || value == null || value === '') {
    return 'member'
  }
  if (typeof value === 'string') {
    const parts = value.split(',').map((part) => part.trim())
    if (parts.includes('developer')) return 'developer'
    if (parts.includes('admin')) return 'admin'
  }
  return 'member'
}
