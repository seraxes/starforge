/**
 * install.sh reset-admin — set a new password for the first STARFORGE_ADMIN_EMAILS
 * account through Better Auth. Does not create a user, does not seed, does not
 * write the password into starforge.env. Shares the update lock with update /
 * modules apply.
 *
 * Pure planners + injectable runners — unit tests stub lookup and password set.
 */

import {
  assertArgvHasNoSecrets,
  type InstallResult,
} from './install-core.mts'
import { generateOwnerPassword, MIN_OWNER_PASSWORD_LENGTH } from './install-configure.mts'
import {
  ANOTHER_UPDATE_RUNNING,
  withInstallUpdateLock,
  type AcquireUpdateLockResult,
} from './install-update-lock.mts'

/** Generated passwords must be at least this long (supplied passwords still use 8). */
export const MIN_GENERATED_RESET_PASSWORD_LENGTH = 16

export type ResetAdminUser = {
  id: string
  email: string
}

export type ResetAdminTerminalPlan = {
  printPasswordOnce: boolean
  /** Present only when a password was generated for the operator to copy. */
  password?: string
}

export type ResetAdminEnvFilePlan = {
  writesPassword: false
  /** Never persist SF_INSTALL_OWNER_PASSWORD or a generated secret here. */
  keysWritten: readonly []
}

export type ResetAdminPlan = {
  action: 'reset'
  email: string
  password: string
  generatedPassword: boolean
  usesSignUpEmail: false
  insertsSfUsersByHand: false
  runsSeed: false
  setsAllowProductionSeed: false
  writesPasswordToEnvFile: false
  terminalPlan: ResetAdminTerminalPlan
  envFilePlan: ResetAdminEnvFilePlan
}

export function firstAdminEmailFromEnv(adminEmailsRaw: string): string {
  return adminEmailsRaw.split(',')[0]?.trim().toLowerCase() ?? ''
}

/**
 * Plan a password reset for the first STARFORGE_ADMIN_EMAILS address.
 * Password comes from SF_INSTALL_OWNER_PASSWORD (or opts.passwordFromEnv); never argv.
 * Blank → generate ≥16 chars for a one-time terminal print.
 */
export function planResetAdmin(opts: {
  adminEmails: string
  passwordFromEnv: string
  argv?: readonly string[]
}): InstallResult & { plan?: ResetAdminPlan; printPasswordOnce?: boolean } {
  const secretArgv = assertArgvHasNoSecrets(opts.argv ?? [])
  if (!secretArgv.ok) {
    return { ok: false, detail: secretArgv.detail }
  }

  const email = firstAdminEmailFromEnv(opts.adminEmails)
  if (!email || !email.includes('@')) {
    return {
      ok: false,
      detail: 'STARFORGE_ADMIN_EMAILS first address is required',
    }
  }

  let password = opts.passwordFromEnv
  let generatedPassword = false
  if (!password.trim()) {
    password = generateOwnerPassword()
    generatedPassword = true
    if (password.length < MIN_GENERATED_RESET_PASSWORD_LENGTH) {
      return {
        ok: false,
        detail: `Generated password must be at least ${MIN_GENERATED_RESET_PASSWORD_LENGTH} characters`,
      }
    }
  } else if (password.length < MIN_OWNER_PASSWORD_LENGTH) {
    return {
      ok: false,
      detail: `SF_INSTALL_OWNER_PASSWORD must be at least ${MIN_OWNER_PASSWORD_LENGTH} characters`,
    }
  }

  const terminalPlan: ResetAdminTerminalPlan = generatedPassword
    ? { printPasswordOnce: true, password }
    : { printPasswordOnce: false }

  const envFilePlan: ResetAdminEnvFilePlan = {
    writesPassword: false,
    keysWritten: [],
  }

  return {
    ok: true,
    detail: generatedPassword
      ? 'Admin password reset planned with generated password'
      : 'Admin password reset planned',
    printPasswordOnce: generatedPassword,
    plan: {
      action: 'reset',
      email,
      password,
      generatedPassword,
      usesSignUpEmail: false,
      insertsSfUsersByHand: false,
      runsSeed: false,
      setsAllowProductionSeed: false,
      writesPasswordToEnvFile: false,
      terminalPlan,
      envFilePlan,
    },
  }
}

export type ResetAdminRunners = {
  findUserByEmail: (email: string) => Promise<ResetAdminUser | null>
  setUserPassword: (opts: {
    userId: string
    newPassword: string
  }) => Promise<void>
  /** Tests assert this is never called. */
  signUpEmail?: (opts: {
    email: string
    password: string
  }) => Promise<void>
}

/**
 * Acquire the shared update lock, then look up the admin and set the password.
 * A held lock refuses with "another update is running" and does not call the setter.
 */
export async function runResetAdmin(opts: {
  installDir: string
  adminEmails: string
  passwordFromEnv: string
  argv?: readonly string[]
  runners: ResetAdminRunners
  acquireLock?: (
    lockPath: string,
  ) => AcquireUpdateLockResult | Promise<AcquireUpdateLockResult>
}): Promise<
  InstallResult & {
    plan?: ResetAdminPlan
    printPasswordOnce?: boolean
  }
> {
  const planned = planResetAdmin({
    adminEmails: opts.adminEmails,
    passwordFromEnv: opts.passwordFromEnv,
    argv: opts.argv,
  })
  if (!planned.ok || !planned.plan) {
    return { ok: false, detail: planned.detail }
  }

  const locked = await withInstallUpdateLock({
    installDir: opts.installDir,
    acquire: opts.acquireLock,
    run: async () => {
      const existing = await opts.runners.findUserByEmail(planned.plan!.email)
      if (!existing) {
        return {
          ok: false as const,
          detail: `Admin user not found for ${planned.plan!.email} — create-owner first; reset-admin does not sign up`,
        }
      }

      await opts.runners.setUserPassword({
        userId: existing.id,
        newPassword: planned.plan!.password,
      })

      return {
        ok: true as const,
        detail: `Password reset for ${existing.email}`,
        plan: planned.plan,
        printPasswordOnce: planned.printPasswordOnce,
      }
    },
  })

  if (!locked.ok) {
    return {
      ok: false,
      detail: locked.detail.includes(ANOTHER_UPDATE_RUNNING)
        ? ANOTHER_UPDATE_RUNNING
        : locked.detail,
    }
  }
  return locked.value
}
