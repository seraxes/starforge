/**
 * product:profiles account doors — DB path for export / hide / purge.
 */

import 'server-only'

import { eq } from 'drizzle-orm'

import { db } from '@/core/db'

import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  ProfilesAccountTableName,
} from './account'
import { PROFILES_ACCOUNT_TABLE_NAMES } from './account'
import { sfProfiles } from '@/modules/profiles/schema'

function emptyTables(): Record<ProfilesAccountTableName, unknown[]> {
  const tables = {} as Record<ProfilesAccountTableName, unknown[]>
  for (const name of PROFILES_ACCOUNT_TABLE_NAMES) {
    tables[name] = []
  }
  return tables
}

/**
 * Export this member’s Profiles rows for account download.
 */
export async function exportOwnProfilesRecordFromDb(
  userId: string,
  opts?: { now?: Date },
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = emptyTables()

  tables.sf_profiles = await db
    .select()
    .from(sfProfiles)
    .where(eq(sfProfiles.userId, id))

  return { exportedAt: now.toISOString(), userId: id, tables }
}

/**
 * Member / Core hide door. Keeps every Profiles row.
 * Never calls purge. Staff accounts are refused.
 */
export async function hideOwnedProfilesContentInDb(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s Profiles rows.
 * Not invoked by hideOwnedProfilesContent.
 */
export async function purgeOwnProfilesRecordFromDb(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  await db.delete(sfProfiles).where(eq(sfProfiles.userId, userId))
  return { ok: true, purged: true }
}
