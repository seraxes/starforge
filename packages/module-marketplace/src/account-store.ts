/**
 * product:marketplace account doors — DB path.
 */

import 'server-only'

import { eq, inArray, or } from 'drizzle-orm'

import { db } from '@/core/db'

import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  MarketplaceAccountTableName,
} from './account'
import { MARKETPLACE_ACCOUNT_TABLE_NAMES } from './account'
import {
  sfMarketplaceInquiries,
  sfMarketplaceListings,
  sfMarketplaceMessages,
  sfMarketplaceOffers,
  sfMarketplaceRatings,
  sfMarketplaceSaves,
} from '@/modules/marketplace/schema'

function emptyTables(): Record<MarketplaceAccountTableName, unknown[]> {
  const tables = {} as Record<MarketplaceAccountTableName, unknown[]>
  for (const name of MARKETPLACE_ACCOUNT_TABLE_NAMES) {
    tables[name] = []
  }
  return tables
}

export async function exportOwnMarketplaceRecordFromDb(
  userId: string,
  opts?: { now?: Date },
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = emptyTables()

  tables.sf_marketplace_categories = []
  tables.sf_marketplace_listings = await db
    .select()
    .from(sfMarketplaceListings)
    .where(eq(sfMarketplaceListings.sellerUserId, id))

  const listingIds = (tables.sf_marketplace_listings as { id: string }[]).map((row) => row.id)

  tables.sf_marketplace_saves = await db
    .select()
    .from(sfMarketplaceSaves)
    .where(eq(sfMarketplaceSaves.userId, id))

  tables.sf_marketplace_inquiries =
    listingIds.length > 0
      ? await db
          .select()
          .from(sfMarketplaceInquiries)
          .where(
            or(
              eq(sfMarketplaceInquiries.buyerUserId, id),
              inArray(sfMarketplaceInquiries.listingId, listingIds),
            )!,
          )
      : await db
          .select()
          .from(sfMarketplaceInquiries)
          .where(eq(sfMarketplaceInquiries.buyerUserId, id))

  const inquiryIds = (tables.sf_marketplace_inquiries as { id: string }[]).map((row) => row.id)

  tables.sf_marketplace_messages = await db
    .select()
    .from(sfMarketplaceMessages)
    .where(eq(sfMarketplaceMessages.authorUserId, id))

  tables.sf_marketplace_offers =
    inquiryIds.length > 0
      ? await db
          .select()
          .from(sfMarketplaceOffers)
          .where(inArray(sfMarketplaceOffers.inquiryId, inquiryIds))
      : []

  tables.sf_marketplace_ratings = await db
    .select()
    .from(sfMarketplaceRatings)
    .where(
      or(
        eq(sfMarketplaceRatings.fromUserId, id),
        eq(sfMarketplaceRatings.toUserId, id),
      )!,
    )

  return { exportedAt: now.toISOString(), userId: id, tables }
}

export async function hideOwnedMarketplaceContentInDb(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }

  const owned = await db
    .select({ id: sfMarketplaceListings.id })
    .from(sfMarketplaceListings)
    .where(eq(sfMarketplaceListings.sellerUserId, userId))
  if (owned.length === 0) return { ok: false, reason: 'not_found' }

  const rows = await db
    .select({ id: sfMarketplaceListings.id, status: sfMarketplaceListings.status })
    .from(sfMarketplaceListings)
    .where(eq(sfMarketplaceListings.sellerUserId, userId))

  let hiddenListingCount = 0
  for (const row of rows) {
    if (row.status === 'removed' || row.status === 'sold') continue
    await db
      .update(sfMarketplaceListings)
      .set({ status: 'hidden' })
      .where(eq(sfMarketplaceListings.id, row.id))
    hiddenListingCount += 1
  }
  return { ok: true, hiddenListingCount, purged: false }
}

export async function purgeOwnMarketplaceRecordFromDb(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  const listingIds = (
    await db
      .select({ id: sfMarketplaceListings.id })
      .from(sfMarketplaceListings)
      .where(eq(sfMarketplaceListings.sellerUserId, userId))
  ).map((row) => row.id)

  const inquiryRows =
    listingIds.length > 0
      ? await db
          .select({ id: sfMarketplaceInquiries.id })
          .from(sfMarketplaceInquiries)
          .where(
            or(
              eq(sfMarketplaceInquiries.buyerUserId, userId),
              inArray(sfMarketplaceInquiries.listingId, listingIds),
            )!,
          )
      : await db
          .select({ id: sfMarketplaceInquiries.id })
          .from(sfMarketplaceInquiries)
          .where(eq(sfMarketplaceInquiries.buyerUserId, userId))
  const inquiryIds = inquiryRows.map((row) => row.id)

  if (inquiryIds.length > 0) {
    await db.delete(sfMarketplaceOffers).where(inArray(sfMarketplaceOffers.inquiryId, inquiryIds))
    await db.delete(sfMarketplaceMessages).where(inArray(sfMarketplaceMessages.inquiryId, inquiryIds))
  }
  await db.delete(sfMarketplaceMessages).where(eq(sfMarketplaceMessages.authorUserId, userId))
  if (inquiryIds.length > 0) {
    await db.delete(sfMarketplaceInquiries).where(inArray(sfMarketplaceInquiries.id, inquiryIds))
  }
  if (listingIds.length > 0) {
    await db.delete(sfMarketplaceRatings).where(
      or(
        eq(sfMarketplaceRatings.fromUserId, userId),
        eq(sfMarketplaceRatings.toUserId, userId),
        inArray(sfMarketplaceRatings.listingId, listingIds),
      )!,
    )
  } else {
    await db.delete(sfMarketplaceRatings).where(
      or(eq(sfMarketplaceRatings.fromUserId, userId), eq(sfMarketplaceRatings.toUserId, userId))!,
    )
  }
  await db.delete(sfMarketplaceSaves).where(eq(sfMarketplaceSaves.userId, userId))
  if (listingIds.length > 0) {
    await db.delete(sfMarketplaceListings).where(inArray(sfMarketplaceListings.id, listingIds))
  }

  return { ok: true, purged: true }
}
