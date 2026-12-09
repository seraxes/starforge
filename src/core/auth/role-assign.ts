import {
  emailIsDeveloperAdminEmail,
  emailIsPlatformOwner,
  userIsDeveloperAdmin,
} from './developer-admin'
import { isStaffAppRole, normalizeAppRole, type AppRole } from './permissions'

type EnvLike = Record<string, string | undefined>

export type RoleAssignActor = {
  id: string
  role?: string | null
  email?: string | null
}

export type RoleAssignTarget = {
  id: string
  role?: string | null
  email?: string | null
}

export type RoleAssignDecision = { ok: true } | { ok: false; error: string }

/** True when the target is a developer by role, owner flag, or developer email list. */
function targetIsDeveloperStaff(
  target: RoleAssignTarget,
  env: EnvLike,
): boolean {
  if (normalizeAppRole(target.role) === 'developer') return true
  if (emailIsPlatformOwner(target.email, env)) return true
  if (
    isStaffAppRole(normalizeAppRole(target.role)) &&
    emailIsDeveloperAdminEmail(target.email, env)
  ) {
    return true
  }
  return false
}

/**
 * Pure rules for Users → set role.
 * Only a developer may assign or remove `developer`. Ordinary admins may set
 * `admin` / `member` for non-developers / non-owners. Self cannot leave staff.
 * The platform owner cannot be demoted off `developer` from this screen.
 */
export function decideSetAppUserRole(input: {
  actor: RoleAssignActor
  target: RoleAssignTarget
  role: AppRole
  env?: EnvLike
}): RoleAssignDecision {
  const { actor, target, role } = input
  const env = input.env ?? process.env
  const actorIsDeveloper = userIsDeveloperAdmin(actor, env)

  if (actor.id === target.id && !isStaffAppRole(role)) {
    return { error: 'You cannot remove your own staff role.', ok: false }
  }

  if (emailIsPlatformOwner(target.email, env) && role !== 'developer') {
    return {
      error: 'The owner stays a developer. Change the owner only in the environment file.',
      ok: false,
    }
  }

  if (!actorIsDeveloper) {
    if (role === 'developer') {
      return { error: 'Only a developer can assign the developer role.', ok: false }
    }
    if (targetIsDeveloperStaff(target, env)) {
      return {
        error: 'Only a developer can change a developer’s or the owner’s role.',
        ok: false,
      }
    }
  }

  return { ok: true }
}
