/**
 * install.sh reset-admin — set a new password for the first STARFORGE_ADMIN_EMAILS
 * account through Better Auth (I3 / D6).
 *
 * Loads /etc/starforge/starforge.env, takes the shared update lock, then runs as
 * starforge. Does not call signUpEmail, does not insert into sf_users, does not
 * run npm run seed, does not set STARFORGE_ALLOW_PRODUCTION_SEED.
 *
 * Password from SF_INSTALL_OWNER_PASSWORD only (never argv). Blank → generate
 * ≥16 chars, print once on the terminal, never write into starforge.env.
 *
 * App imports pull `server-only`. tsx resolves that package before a preload
 * can see the bare specifier, and the package throws. Register a resolve hook
 * first, then import the app (same as install-create-owner).
 */

import { registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

import {
  DEFAULT_ENV_FILE_PATH,
  STARFORGE_SERVICE_USER,
  assertArgvHasNoSecrets,
  ownerResetAdminArgv,
  serviceUserExecPlans,
  serviceUserRuntimeEnv,
  serviceUserTreePlans,
} from './lib/install-core.mts'
import { loadStarforgeEnvFile } from './lib/install-env.mts'
import {
  planResetAdmin,
  runResetAdmin,
} from './lib/install-reset-admin.mts'
import { withInstallUpdateLock } from './lib/install-update-lock.mts'

const shim = pathToFileURL(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'server-only-shim.cjs'),
).href

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') {
      return { url: shim, shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
})

const WORKER_ENV = 'SF_INSTALL_RESET_ADMIN_WORKER'

class ResetAdminFailed extends Error {}

function fail(message: string): never {
  console.error(`FAIL  install-reset-admin: ${message}`)
  // Throw (do not process.exit) so lock cleanup in withInstallUpdateLock still runs.
  throw new ResetAdminFailed(message)
}

function log(message: string): void {
  console.log(`install-reset-admin: ${message}`)
}

function isRootProcess(): boolean {
  return typeof process.getuid === 'function' && process.getuid() === 0
}

let serviceTreePreparedFor = ''

function ensureServiceUserTree(targetDir: string): void {
  if (process.platform === 'win32' || !isRootProcess()) return
  if (serviceTreePreparedFor === targetDir) return
  for (const plan of serviceUserTreePlans(targetDir)) {
    const result = spawnSync(plan.command, plan.args, { encoding: 'utf8' })
    if (result.status !== 0) {
      const detail =
        (typeof result.stderr === 'string' ? result.stderr : '') ||
        (typeof result.stdout === 'string' ? result.stdout : '') ||
        result.error?.message ||
        'failed'
      throw new Error(
        `${plan.command} ${targetDir} as ${STARFORGE_SERVICE_USER} failed: ${detail}`,
      )
    }
  }
  serviceTreePreparedFor = targetDir
}

function runAsStarforge(
  command: string,
  args: string[],
  opts: { cwd: string; env: NodeJS.ProcessEnv },
): void {
  ensureServiceUserTree(opts.cwd)
  const runEnv = serviceUserRuntimeEnv(opts.env, opts.cwd)
  let lastDetail = 'runuser and sudo missing'
  for (const plan of serviceUserExecPlans(command, args)) {
    const result = spawnSync(plan.command, plan.args, {
      cwd: opts.cwd,
      stdio: 'inherit',
      shell: false,
      env: runEnv,
    })
    if (result.status === 0) return
    if (result.status !== null) {
      throw new Error(
        `${command} ${args.join(' ')} as ${STARFORGE_SERVICE_USER} failed (exit ${result.status})`,
      )
    }
    lastDetail = result.error?.message ?? lastDetail
  }
  throw new Error(`Could not start ${command} as ${STARFORGE_SERVICE_USER}: ${lastDetail}`)
}

/**
 * Set the password through Better Auth's server API (`auth.api.resetPassword`).
 * Admin `setUserPassword` needs a session in 1.7.x; resetPassword hashes and
 * updates the credential account the same way after a short-lived token.
 */
async function setUserPasswordThroughBetterAuth(
  userId: string,
  newPassword: string,
): Promise<void> {
  const { randomBytes } = await import('node:crypto')
  const { auth } = await import('../src/core/auth')
  const ctx = await auth.$context
  const token = randomBytes(32).toString('base64url')
  await ctx.internalAdapter.createVerificationValue({
    identifier: `reset-password:${token}`,
    value: userId,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  })
  await auth.api.resetPassword({
    body: { newPassword, token },
  })
}

async function findUserByEmail(
  email: string,
): Promise<{ id: string; email: string } | null> {
  const { eq } = await import('drizzle-orm')
  const { db } = await import('../src/core/db')
  const { sfUsers } = await import('../src/core/db/schema')
  const [existing] = await db
    .select({ id: sfUsers.id, email: sfUsers.email })
    .from(sfUsers)
    .where(eq(sfUsers.email, email))
    .limit(1)
  return existing ?? null
}

async function runWorker(): Promise<void> {
  if (process.env.STARFORGE_ALLOW_PRODUCTION_SEED) {
    fail('STARFORGE_ALLOW_PRODUCTION_SEED must not be set for reset-admin')
  }

  const adminEmails = process.env.STARFORGE_ADMIN_EMAILS ?? ''
  const passwordFromEnv = process.env.SF_INSTALL_OWNER_PASSWORD ?? ''
  const planned = planResetAdmin({
    adminEmails,
    passwordFromEnv,
    argv: [],
  })
  if (!planned.ok || !planned.plan) fail(planned.detail)

  const existing = await findUserByEmail(planned.plan.email)
  if (!existing) {
    fail(
      `Admin user not found for ${planned.plan.email} — create-owner first; reset-admin does not sign up`,
    )
  }

  await setUserPasswordThroughBetterAuth(existing.id, planned.plan.password)
  log(`password reset for ${existing.email}`)
}

async function runCli(argv: string[]): Promise<void> {
  const secretArgv = assertArgvHasNoSecrets(argv)
  if (!secretArgv.ok) fail(secretArgv.detail)

  const rootDir = process.cwd()
  const envFilePath =
    process.env.STARFORGE_ENV_FILE?.trim() || DEFAULT_ENV_FILE_PATH

  const locked = await withInstallUpdateLock({
    installDir: rootDir,
    run: async () => {
      const loaded = loadStarforgeEnvFile({
        envFilePath,
        baseEnv: process.env,
      })
      if (!loaded.ok) fail(loaded.detail)

      const planned = planResetAdmin({
        adminEmails: loaded.env.STARFORGE_ADMIN_EMAILS ?? '',
        passwordFromEnv: process.env.SF_INSTALL_OWNER_PASSWORD ?? '',
        argv,
      })
      if (!planned.ok || !planned.plan) fail(planned.detail)

      if (
        planned.plan.writesPasswordToEnvFile ||
        planned.plan.envFilePlan.writesPassword
      ) {
        fail('Internal error: reset-admin must not write the password to the env file')
      }

      if (planned.printPasswordOnce && planned.plan.terminalPlan.password) {
        // Print once for the operator. Do not write to starforge.env, progress, or host.log.
        console.log(
          `install-reset-admin: generated password (copy once): ${planned.plan.terminalPlan.password}`,
        )
      }

      const childEnv: NodeJS.ProcessEnv = {
        ...loaded.env,
        SF_INSTALL_OWNER_PASSWORD: planned.plan.password,
        [WORKER_ENV]: '1',
      }
      // Do not leave a seeding flag on the worker.
      delete childEnv.STARFORGE_SEEDING
      delete childEnv.STARFORGE_ALLOW_PRODUCTION_SEED

      if (isRootProcess()) {
        const worker = ownerResetAdminArgv()
        runAsStarforge(worker.command, worker.args, {
          cwd: rootDir,
          env: childEnv,
        })
        return
      }

      // Non-root (tests / already starforge): set password in this process.
      const ran = await runResetAdmin({
        installDir: rootDir,
        adminEmails: loaded.env.STARFORGE_ADMIN_EMAILS ?? '',
        passwordFromEnv: planned.plan.password,
        argv: [],
        runners: {
          findUserByEmail,
          setUserPassword: async ({ userId, newPassword }) => {
            await setUserPasswordThroughBetterAuth(userId, newPassword)
          },
        },
        // Lock already held by the outer withInstallUpdateLock.
        acquireLock: () => ({
          ok: true,
          lock: { release() {} },
        }),
      })
      if (!ran.ok) fail(ran.detail)
      log(ran.detail)
    },
  })

  if (!locked.ok) fail(locked.detail)
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  if (process.env[WORKER_ENV] === '1') {
    await runWorker()
    return
  }
  await runCli(argv)
}

main().catch((err) => {
  if (!(err instanceof ResetAdminFailed)) {
    console.error(err instanceof Error ? err.message : err)
  }
  process.exit(1)
})
