/**
 * product:ads account doors — DB path for export / hide / purge.
 *
 * Exposed on `@/modules/ads/api.server` for `loadModuleDoor('ads-api-server')`.
 * Hide keeps rows. Purge deletes this user’s Ads rows (Core retention only).
 */

import 'server-only'

import { eq } from 'drizzle-orm'

import { db } from '@/core/db'

import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  AdsAccountTableName,
} from './account'
import { ADS_ACCOUNT_TABLE_NAMES } from './account'
import { sfAdsCampaigns, sfAdsCredits } from '@/modules/ads/schema'

function emptyTables(): Record<AdsAccountTableName, unknown[]> {
  const tables = {} as Record<AdsAccountTableName, unknown[]>
  for (const name of ADS_ACCOUNT_TABLE_NAMES) {
    tables[name] = []
  }
  return tables
}

/**
 * Export this member’s Ads rows for account download.
 * Null when userId is empty.
 */
export async function exportOwnAdsRecordFromDb(
  userId: string,
  opts?: { now?: Date },
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = emptyTables()

  tables.sf_ads_packages = []
  tables.sf_ads_placements = []

  tables.sf_ads_credits = await db
    .select()
    .from(sfAdsCredits)
    .where(eq(sfAdsCredits.buyerUserId, id))

  tables.sf_ads_campaigns = await db
    .select()
    .from(sfAdsCampaigns)
    .where(eq(sfAdsCampaigns.buyerUserId, id))

  return { exportedAt: now.toISOString(), userId: id, tables }
}

/**
 * Member / Core hide door. Keeps every Ads row.
 * Never calls purge. Staff accounts are refused.
 */
export async function hideOwnedAdsContentInDb(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s Ads rows.
 * Not invoked by hideOwnedAdsContent. Site catalogs stay.
 */
export async function purgeOwnAdsRecordFromDb(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  await db.transaction(async (tx) => {
    await tx.delete(sfAdsCampaigns).where(eq(sfAdsCampaigns.buyerUserId, userId))
    await tx.delete(sfAdsCredits).where(eq(sfAdsCredits.buyerUserId, userId))
  })

  return { ok: true, purged: true }
}
