/**
 * One-shot owner signup for the Linux installer (I3).
 *
 * Called with STARFORGE_SEEDING=1 for this process only. Uses Better Auth
 * signUpEmail — does not insert into sf_users by hand, does not run npm run seed,
 * does not set STARFORGE_ALLOW_PRODUCTION_SEED.
 *
 * Credentials arrive via env (not argv, not starforge.env):
 *   SF_INSTALL_OWNER_NAME, SF_INSTALL_OWNER_EMAIL, SF_INSTALL_OWNER_PASSWORD
 *
 * App imports pull `server-only`. tsx resolves that package before a preload
 * can see the bare specifier, and the package throws. Register a resolve hook
 * first, then import the app.
 */

import { registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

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

function fail(message: string): never {
  console.error(`FAIL  install-create-owner: ${message}`)
  process.exit(1)
}

async function main(): Promise<void> {
  if (process.env.STARFORGE_ALLOW_PRODUCTION_SEED) {
    fail('STARFORGE_ALLOW_PRODUCTION_SEED must not be set for installer owner signup')
  }
  if (process.env.STARFORGE_SEEDING !== '1') {
    fail('STARFORGE_SEEDING=1 is required for installer owner signup')
  }

  const name = (process.env.SF_INSTALL_OWNER_NAME ?? '').trim()
  const email = (process.env.SF_INSTALL_OWNER_EMAIL ?? '').trim().toLowerCase()
  const password = process.env.SF_INSTALL_OWNER_PASSWORD ?? ''

  if (!name) fail('SF_INSTALL_OWNER_NAME is required')
  if (!email || !email.includes('@')) fail('SF_INSTALL_OWNER_EMAIL is required')
  if (password.length < 8) fail('SF_INSTALL_OWNER_PASSWORD must be at least 8 characters')

  const { eq } = await import('drizzle-orm')
  const { auth } = await import('../src/core/auth')
  const { db } = await import('../src/core/db')
  const { sfUsers } = await import('../src/core/db/schema')

  const [existing] = await db
    .select({ id: sfUsers.id, email: sfUsers.email })
    .from(sfUsers)
    .where(eq(sfUsers.email, email))
    .limit(1)

  if (existing) {
    console.log(`install-create-owner: owner already exists (${existing.email}) — skip`)
    return
  }

  await auth.api.signUpEmail({
    body: { name, email, password },
  })

  console.log(`install-create-owner: created ${email} via signUpEmail`)
}

main()
  .then(() => {
    // Same as the starter: an open Redis client would keep this process up
    // and the installer would never move on to the build.
    process.exit(0)
  })
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
