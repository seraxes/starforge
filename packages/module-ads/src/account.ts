/**
 * product:ads account doors — export / hide / purge.
 *
 * Core calls these through `loadModuleDoor('ads-api-server')`.
 * Hide keeps every registered table’s rows. Purge runs only when Core asks
 * after retention + final approval. This pack does not own the one-year clock.
 * A staff account is refused by the member hide flow (`staff_account`).
 *
 * Public absence while retained uses Core `sf_users.hiddenAt`.
 */

import type {
  AdsCampaignRecord,
  AdsCreditBalanceRecord,
  AdsPackageRecord,
  AdsPlacementRecord,
} from './types'

/** Every `sf_ads_*` table must appear here with export, hide, and purge. */
export const ADS_ACCOUNT_TABLE_NAMES = [
  'sf_ads_packages',
  'sf_ads_placements',
  'sf_ads_credits',
  'sf_ads_campaigns',
] as const

export type AdsAccountTableName = (typeof ADS_ACCOUNT_TABLE_NAMES)[number]

export type AccountPackageRow = AdsPackageRecord
export type AccountPlacementRow = AdsPlacementRecord
export type AccountCreditRow = AdsCreditBalanceRecord
export type AccountCampaignRow = AdsCampaignRecord

export type AdsAccountBag = {
  packages: Map<string, AccountPackageRow>
  placements: Map<string, AccountPlacementRow>
  credits: Map<string, AccountCreditRow>
  campaigns: Map<string, AccountCampaignRow>
}

export type AdsAccountTableHandlers = {
  table: AdsAccountTableName
  exportRows: (bag: AdsAccountBag, userId: string) => unknown[]
  /** Must keep rows. */
  hide: (bag: AdsAccountBag, userId: string, now: Date) => void
  /** Hard-delete this user’s rows from the table. */
  purge: (bag: AdsAccountBag, userId: string) => void
}

export type AccountDoorRefuseReason =
  | 'invalid'
  | 'disabled'
  | 'staff_account'
  | 'not_found'

export type AccountHideResult =
  | { ok: true; purged: false }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountPurgeResult =
  | { ok: true; purged: true }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountExportPayload = {
  exportedAt: string
  userId: string
  tables: Record<AdsAccountTableName, unknown[]>
}

/** Parse `pgTable('sf_ads_…')` names from Ads schema.ts source text. */
export function listSfAdsTablesFromSchemaSource(source: string): string[] {
  const found = new Set<string>()
  for (const match of source.matchAll(
    /pgTable\(\s*['"](sf_ads_[a-z0-9_]+)['"]/g,
  )) {
    const name = match[1]
    if (name) found.add(name)
  }
  return [...found].sort()
}

export function listRegisteredAdsAccountTables(): AdsAccountTableName[] {
  return [...ADS_ACCOUNT_TABLE_NAMES]
}

function emptyBag(): AdsAccountBag {
  return {
    packages: new Map(),
    placements: new Map(),
    credits: new Map(),
    campaigns: new Map(),
  }
}

/** Registry: one entry per `sf_ads_*` table with export / hide / purge. */
export const ADS_ACCOUNT_REGISTRY: readonly AdsAccountTableHandlers[] = [
  {
    table: 'sf_ads_packages',
    exportRows: () => [],
    hide: () => {
      /* site catalog — keep */
    },
    purge: () => {
      /* site catalog — not purged with a member */
    },
  },
  {
    table: 'sf_ads_placements',
    exportRows: () => [],
    hide: () => {
      /* site catalog — keep */
    },
    purge: () => {
      /* site catalog — not purged with a member */
    },
  },
  {
    table: 'sf_ads_credits',
    exportRows: (bag, userId) =>
      [...bag.credits.values()].filter((row) => row.buyerUserId === userId),
    hide: () => {
      /* keep rows — public absence uses Core sf_users.hiddenAt */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.credits) {
        if (row.buyerUserId === userId) bag.credits.delete(id)
      }
    },
  },
  {
    table: 'sf_ads_campaigns',
    exportRows: (bag, userId) =>
      [...bag.campaigns.values()].filter((row) => row.buyerUserId === userId),
    hide: () => {
      /* keep rows — public absence uses Core sf_users.hiddenAt */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.campaigns) {
        if (row.buyerUserId === userId) bag.campaigns.delete(id)
      }
    },
  },
]

/**
 * GDPR-style export of this member’s Ads rows.
 * Returns null when userId is empty (caller treats as omit).
 */
export function exportOwnAdsRecord(
  bag: AdsAccountBag,
  userId: string,
  opts?: { now?: Date },
): AccountExportPayload | null {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = {} as Record<AdsAccountTableName, unknown[]>
  for (const handlers of ADS_ACCOUNT_REGISTRY) {
    tables[handlers.table] = handlers.exportRows(bag, id)
  }
  return {
    exportedAt: now.toISOString(),
    userId: id,
    tables,
  }
}

/**
 * Member / Core hide door. Keeps every table’s rows.
 * Never calls purge. Staff accounts are refused (`staff_account`).
 */
export function hideOwnedAdsContent(
  bag: AdsAccountBag,
  input: { userId: string; isStaff?: boolean },
  opts?: { now?: Date },
): AccountHideResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }

  const now = opts?.now ?? new Date()
  for (const handlers of ADS_ACCOUNT_REGISTRY) {
    handlers.hide(bag, userId, now)
  }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s rows from every registered table.
 * Not called by the member hide flow. Campaigns run before credits so buyer rows
 * leave before the credit balance; site catalogs stay.
 */
export function purgeOwnAdsRecord(
  bag: AdsAccountBag,
  input: { userId: string },
): AccountPurgeResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  const byTable = new Map(ADS_ACCOUNT_REGISTRY.map((row) => [row.table, row]))
  const order: AdsAccountTableName[] = [
    'sf_ads_campaigns',
    'sf_ads_credits',
    'sf_ads_packages',
    'sf_ads_placements',
  ]
  for (const table of order) {
    byTable.get(table)?.purge(bag, userId)
  }
  return { ok: true, purged: true }
}

/**
 * In-memory account bag for unit tests.
 * Optional `onPurge` / `onHide` let tests assert the member path never purges.
 */
export function createAccountMemory(opts?: {
  now?: () => Date
  onPurge?: (userId: string) => void
  onHide?: (userId: string) => void
}): {
  bag: AdsAccountBag
  exportOwn: (userId: string) => AccountExportPayload | null
  hideOwned: (input: { userId: string; isStaff?: boolean }) => AccountHideResult
  purgeOwn: (input: { userId: string }) => AccountPurgeResult
  seedPackage: (row: AccountPackageRow) => void
  seedPlacement: (row: AccountPlacementRow) => void
  seedCredit: (row: AccountCreditRow) => void
  seedCampaign: (row: AccountCampaignRow) => void
  countOwnedCampaigns: (userId: string) => number
  countOwnedCredits: (userId: string) => number
} {
  const bag = emptyBag()
  const now = opts?.now ?? (() => new Date())

  return {
    bag,
    exportOwn: (userId) => exportOwnAdsRecord(bag, userId, { now: now() }),
    hideOwned: (input) => {
      opts?.onHide?.(input.userId.trim())
      return hideOwnedAdsContent(bag, input, { now: now() })
    },
    purgeOwn: (input) => {
      opts?.onPurge?.(input.userId.trim())
      return purgeOwnAdsRecord(bag, input)
    },
    seedPackage: (row) => {
      bag.packages.set(row.id, row)
    },
    seedPlacement: (row) => {
      bag.placements.set(row.id, row)
    },
    seedCredit: (row) => {
      bag.credits.set(row.id, row)
    },
    seedCampaign: (row) => {
      bag.campaigns.set(row.id, row)
    },
    countOwnedCampaigns: (userId) =>
      [...bag.campaigns.values()].filter((row) => row.buyerUserId === userId)
        .length,
    countOwnedCredits: (userId) =>
      [...bag.credits.values()].filter((row) => row.buyerUserId === userId)
        .length,
  }
}
