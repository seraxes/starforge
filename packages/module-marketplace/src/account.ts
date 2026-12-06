/**
 * product:marketplace account doors — export / hide / purge.
 * Hide keeps rows (listings → status hidden). Purge runs only when Core asks.
 */

import type { MarketplaceCategoryRecord, MarketplaceListingRecord } from './types'

/** Every `sf_marketplace_*` table must appear here with export, hide, and purge. */
export const MARKETPLACE_ACCOUNT_TABLE_NAMES = [
  'sf_marketplace_categories',
  'sf_marketplace_listings',
  'sf_marketplace_saves',
  'sf_marketplace_inquiries',
  'sf_marketplace_messages',
  'sf_marketplace_offers',
  'sf_marketplace_ratings',
] as const

export type MarketplaceAccountTableName =
  (typeof MARKETPLACE_ACCOUNT_TABLE_NAMES)[number]

export type AccountListingRow = MarketplaceListingRecord
export type AccountCategoryRow = MarketplaceCategoryRecord

export type AccountSaveRow = {
  id: string
  userId: string
  listingId: string
  createdAt: Date
  updatedAt: Date
}

export type AccountInquiryRow = {
  id: string
  listingId: string
  buyerUserId: string
  createdAt: Date
  updatedAt: Date
}

export type AccountMessageRow = {
  id: string
  inquiryId: string
  authorUserId: string
  body: string
  kind: string
  createdAt: Date
  updatedAt: Date
}

export type AccountOfferRow = {
  id: string
  inquiryId: string
  amountMinor: number
  status: string
  createdAt: Date
  updatedAt: Date
}

export type AccountRatingRow = {
  id: string
  fromUserId: string
  toUserId: string
  listingId: string
  direction: string
  score: number
  note: string
  hidden: boolean
  createdAt: Date
  updatedAt: Date
}

export type MarketplaceAccountBag = {
  categories: Map<string, AccountCategoryRow>
  listings: Map<string, AccountListingRow>
  saves: Map<string, AccountSaveRow>
  inquiries: Map<string, AccountInquiryRow>
  messages: Map<string, AccountMessageRow>
  offers: Map<string, AccountOfferRow>
  ratings: Map<string, AccountRatingRow>
}

export type MarketplaceAccountTableHandlers = {
  table: MarketplaceAccountTableName
  exportRows: (bag: MarketplaceAccountBag, userId: string) => unknown[]
  hide: (bag: MarketplaceAccountBag, userId: string, now: Date) => void
  purge: (bag: MarketplaceAccountBag, userId: string) => void
}

export type AccountDoorRefuseReason =
  | 'invalid'
  | 'disabled'
  | 'staff_account'
  | 'not_found'

export type AccountHideResult =
  | { ok: true; hiddenListingCount: number; purged: false }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountPurgeResult =
  | { ok: true; purged: true }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountExportPayload = {
  exportedAt: string
  userId: string
  tables: Record<MarketplaceAccountTableName, unknown[]>
}

export function listSfMarketplaceTablesFromSchemaSource(source: string): string[] {
  const found = new Set<string>()
  for (const match of source.matchAll(/pgTable\(\s*['"](sf_marketplace_[a-z0-9_]+)['"]/g)) {
    const name = match[1]
    if (name) found.add(name)
  }
  return [...found].sort()
}

export function listRegisteredMarketplaceAccountTables(): MarketplaceAccountTableName[] {
  return [...MARKETPLACE_ACCOUNT_TABLE_NAMES]
}

function ownedListingIds(bag: MarketplaceAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.listings.values()]
      .filter((row) => row.sellerUserId === userId)
      .map((row) => row.id),
  )
}

function ownedInquiryIds(bag: MarketplaceAccountBag, userId: string): Set<string> {
  const owned = ownedListingIds(bag, userId)
  return new Set(
    [...bag.inquiries.values()]
      .filter((row) => row.buyerUserId === userId || owned.has(row.listingId))
      .map((row) => row.id),
  )
}

function emptyBag(): MarketplaceAccountBag {
  return {
    categories: new Map(),
    listings: new Map(),
    saves: new Map(),
    inquiries: new Map(),
    messages: new Map(),
    offers: new Map(),
    ratings: new Map(),
  }
}

export const MARKETPLACE_ACCOUNT_REGISTRY: readonly MarketplaceAccountTableHandlers[] = [
  {
    table: 'sf_marketplace_categories',
    exportRows: () => [],
    hide: () => {
      /* site catalog — keep */
    },
    purge: () => {
      /* site catalog — not purged with a member */
    },
  },
  {
    table: 'sf_marketplace_listings',
    exportRows: (bag, userId) =>
      [...bag.listings.values()].filter((row) => row.sellerUserId === userId),
    hide: (bag, userId) => {
      for (const [id, row] of bag.listings) {
        if (row.sellerUserId !== userId) continue
        if (row.status === 'removed' || row.status === 'sold') continue
        bag.listings.set(id, { ...row, status: 'hidden' })
      }
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.listings) {
        if (row.sellerUserId === userId) bag.listings.delete(id)
      }
    },
  },
  {
    table: 'sf_marketplace_saves',
    exportRows: (bag, userId) =>
      [...bag.saves.values()].filter((row) => row.userId === userId),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.saves) {
        if (row.userId === userId) bag.saves.delete(id)
      }
    },
  },
  {
    table: 'sf_marketplace_inquiries',
    exportRows: (bag, userId) => {
      const owned = ownedListingIds(bag, userId)
      return [...bag.inquiries.values()].filter(
        (row) => row.buyerUserId === userId || owned.has(row.listingId),
      )
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const owned = ownedListingIds(bag, userId)
      for (const [id, row] of bag.inquiries) {
        if (row.buyerUserId === userId || owned.has(row.listingId)) {
          bag.inquiries.delete(id)
        }
      }
    },
  },
  {
    table: 'sf_marketplace_messages',
    exportRows: (bag, userId) =>
      [...bag.messages.values()].filter((row) => row.authorUserId === userId),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const inquiries = ownedInquiryIds(bag, userId)
      for (const [id, row] of bag.messages) {
        if (row.authorUserId === userId || inquiries.has(row.inquiryId)) {
          bag.messages.delete(id)
        }
      }
    },
  },
  {
    table: 'sf_marketplace_offers',
    exportRows: (bag, userId) => {
      const inquiries = ownedInquiryIds(bag, userId)
      return [...bag.offers.values()].filter((row) => inquiries.has(row.inquiryId))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const inquiries = ownedInquiryIds(bag, userId)
      for (const [id, row] of bag.offers) {
        if (inquiries.has(row.inquiryId)) bag.offers.delete(id)
      }
    },
  },
  {
    table: 'sf_marketplace_ratings',
    exportRows: (bag, userId) =>
      [...bag.ratings.values()].filter(
        (row) => row.fromUserId === userId || row.toUserId === userId,
      ),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const owned = ownedListingIds(bag, userId)
      for (const [id, row] of bag.ratings) {
        if (row.fromUserId === userId || row.toUserId === userId || owned.has(row.listingId)) {
          bag.ratings.delete(id)
        }
      }
    },
  },
]

export function exportOwnMarketplaceRecord(
  bag: MarketplaceAccountBag,
  userId: string,
  opts?: { now?: Date },
): AccountExportPayload | null {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = {} as Record<MarketplaceAccountTableName, unknown[]>
  for (const handlers of MARKETPLACE_ACCOUNT_REGISTRY) {
    tables[handlers.table] = handlers.exportRows(bag, id)
  }
  return { exportedAt: now.toISOString(), userId: id, tables }
}

export function hideOwnedMarketplaceContent(
  bag: MarketplaceAccountBag,
  input: { userId: string; isStaff?: boolean },
  opts?: { now?: Date },
): AccountHideResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }

  const before = [...bag.listings.values()].filter((r) => r.sellerUserId === userId).length
  if (before === 0) return { ok: false, reason: 'not_found' }

  const now = opts?.now ?? new Date()
  for (const handlers of MARKETPLACE_ACCOUNT_REGISTRY) {
    handlers.hide(bag, userId, now)
  }
  const hiddenListingCount = [...bag.listings.values()].filter(
    (r) => r.sellerUserId === userId && r.status === 'hidden',
  ).length
  if (hiddenListingCount === 0) return { ok: false, reason: 'not_found' }
  return { ok: true, hiddenListingCount, purged: false }
}

export function purgeOwnMarketplaceRecord(
  bag: MarketplaceAccountBag,
  input: { userId: string },
): AccountPurgeResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  const order: MarketplaceAccountTableName[] = [
    'sf_marketplace_offers',
    'sf_marketplace_messages',
    'sf_marketplace_inquiries',
    'sf_marketplace_ratings',
    'sf_marketplace_saves',
    'sf_marketplace_listings',
    'sf_marketplace_categories',
  ]
  const byTable = new Map(MARKETPLACE_ACCOUNT_REGISTRY.map((row) => [row.table, row]))
  for (const table of order) {
    byTable.get(table)?.purge(bag, userId)
  }
  return { ok: true, purged: true }
}

export function createAccountMemory(opts?: {
  now?: () => Date
  onPurge?: (userId: string) => void
  onHide?: (userId: string) => void
}): {
  bag: MarketplaceAccountBag
  exportOwn: (userId: string) => AccountExportPayload | null
  hideOwned: (input: { userId: string; isStaff?: boolean }) => AccountHideResult
  purgeOwn: (input: { userId: string }) => AccountPurgeResult
  seedListing: (row: AccountListingRow) => void
  seedSave: (row: AccountSaveRow) => void
  countOwnedListings: (userId: string) => number
} {
  const bag = emptyBag()
  const now = opts?.now ?? (() => new Date())

  return {
    bag,
    exportOwn: (userId) => exportOwnMarketplaceRecord(bag, userId, { now: now() }),
    hideOwned: (input) => {
      opts?.onHide?.(input.userId.trim())
      return hideOwnedMarketplaceContent(bag, input, { now: now() })
    },
    purgeOwn: (input) => {
      opts?.onPurge?.(input.userId.trim())
      return purgeOwnMarketplaceRecord(bag, input)
    },
    seedListing: (row) => {
      bag.listings.set(row.id, row)
    },
    seedSave: (row) => {
      bag.saves.set(row.id, row)
    },
    countOwnedListings: (userId) =>
      [...bag.listings.values()].filter((row) => row.sellerUserId === userId).length,
  }
}