/**
 * One-shot owner signup for the Linux installer (I3).
 *
 * Called by scripts/install-configure.mts with STARFORGE_SEEDING=1 for this
 * process only. Uses Better Auth signUpEmail — does not insert into sf_users
 * by hand, does not run npm run seed, does not set STARFORGE_ALLOW_PRODUCTION_SEED.
 *
 * Credentials arrive via env (not argv, not starforge.env):
 *   SF_INSTALL_OWNER_NAME, SF_INSTALL_OWNER_EMAIL, SF_INSTALL_OWNER_PASSWORD
 */

import { eq } from 'drizzle-orm'

import { auth } from '../src/core/auth'
import { db } from '../src/core/db'
import { sfUsers } from '../src/core/db/schema'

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

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
