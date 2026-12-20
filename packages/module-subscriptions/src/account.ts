/**
 * product:subscriptions account doors — export / hide / purge.
 *
 * Core calls these through `loadModuleDoor('subscriptions-api-server')`.
 * Hide keeps every registered table’s rows. Purge runs only when Core asks
 * after retention + final approval. This pack does not own the one-year clock.
 * A staff account is refused by the member hide flow (`staff_account`).
 *
 * Public absence while retained uses Core `sf_users.hiddenAt`.
 */

import type {
  SubscriptionPeriodRecord,
  SubscriptionPlanRecord,
  SubscriptionSeatRecord,
} from './types'

/** Every `sf_sub_*` table must appear here with export, hide, and purge. */
export const SUBSCRIPTIONS_ACCOUNT_TABLE_NAMES = [
  'sf_sub_plans',
  'sf_sub_periods',
  'sf_sub_seats',
  'sf_sub_upgrade_paths',
] as const

export type SubscriptionsAccountTableName =
  (typeof SUBSCRIPTIONS_ACCOUNT_TABLE_NAMES)[number]

export type AccountPlanRow = SubscriptionPlanRecord
export type AccountPeriodRow = SubscriptionPeriodRecord
export type AccountSeatRow = SubscriptionSeatRecord
export type AccountUpgradePathRow = {
  id: string
  fromPlanId: string
  toPlanId: string
  creditMode: string
  createdAt: Date
}

export type SubscriptionsAccountBag = {
  plans: Map<string, AccountPlanRow>
  periods: Map<string, AccountPeriodRow>
  seats: Map<string, AccountSeatRow>
  upgradePaths: Map<string, AccountUpgradePathRow>
}

export type SubscriptionsAccountTableHandlers = {
  table: SubscriptionsAccountTableName
  exportRows: (bag: SubscriptionsAccountBag, userId: string) => unknown[]
  /** Must keep rows. */
  hide: (bag: SubscriptionsAccountBag, userId: string, now: Date) => void
  /** Hard-delete this user’s rows from the table. */
  purge: (bag: SubscriptionsAccountBag, userId: string) => void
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
  tables: Record<SubscriptionsAccountTableName, unknown[]>
}

/** Parse `pgTable('sf_sub_…')` names from Subscriptions schema.ts source text. */
export function listSfSubTablesFromSchemaSource(source: string): string[] {
  const found = new Set<string>()
  for (const match of source.matchAll(/pgTable\(\s*['"](sf_sub_[a-z0-9_]+)['"]/g)) {
    const name = match[1]
    if (name) found.add(name)
  }
  return [...found].sort()
}

export function listRegisteredSubscriptionsAccountTables(): SubscriptionsAccountTableName[] {
  return [...SUBSCRIPTIONS_ACCOUNT_TABLE_NAMES]
}

function emptyBag(): SubscriptionsAccountBag {
  return {
    plans: new Map(),
    periods: new Map(),
    seats: new Map(),
    upgradePaths: new Map(),
  }
}

function ownedPeriodIds(bag: SubscriptionsAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.periods.values()]
      .filter((row) => row.userId === userId)
      .map((row) => row.id),
  )
}

/** Registry: one entry per `sf_sub_*` table with export / hide / purge. */
export const SUBSCRIPTIONS_ACCOUNT_REGISTRY: readonly SubscriptionsAccountTableHandlers[] =
  [
    {
      table: 'sf_sub_plans',
      exportRows: () => [],
      hide: () => {
        /* site catalog — keep */
      },
      purge: () => {
        /* site catalog — not purged with a member */
      },
    },
    {
      table: 'sf_sub_periods',
      exportRows: (bag, userId) =>
        [...bag.periods.values()].filter((row) => row.userId === userId),
      hide: () => {
        /* keep rows — public absence uses Core sf_users.hiddenAt */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.periods) {
          if (row.userId === userId) bag.periods.delete(id)
        }
      },
    },
    {
      table: 'sf_sub_seats',
      exportRows: (bag, userId) => {
        const owned = ownedPeriodIds(bag, userId)
        return [...bag.seats.values()].filter(
          (row) => row.userId === userId || owned.has(row.periodId),
        )
      },
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        const owned = ownedPeriodIds(bag, userId)
        for (const [id, row] of bag.seats) {
          if (row.userId === userId || owned.has(row.periodId)) {
            bag.seats.delete(id)
          }
        }
      },
    },
    {
      table: 'sf_sub_upgrade_paths',
      exportRows: () => [],
      hide: () => {
        /* site catalog — keep */
      },
      purge: () => {
        /* site catalog — not purged with a member */
      },
    },
  ]

/**
 * GDPR-style export of this member’s Subscriptions rows.
 * Returns null when userId is empty (caller treats as omit).
 */
export function exportOwnSubscriptionsRecord(
  bag: SubscriptionsAccountBag,
  userId: string,
  opts?: { now?: Date },
): AccountExportPayload | null {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = {} as Record<SubscriptionsAccountTableName, unknown[]>
  for (const handlers of SUBSCRIPTIONS_ACCOUNT_REGISTRY) {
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
export function hideOwnedSubscriptionsContent(
  bag: SubscriptionsAccountBag,
  input: { userId: string; isStaff?: boolean },
  opts?: { now?: Date },
): AccountHideResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }

  const now = opts?.now ?? new Date()
  for (const handlers of SUBSCRIPTIONS_ACCOUNT_REGISTRY) {
    handlers.hide(bag, userId, now)
  }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s rows from every registered table.
 * Not called by the member hide flow. Seats run before periods so ownership is known.
 */
export function purgeOwnSubscriptionsRecord(
  bag: SubscriptionsAccountBag,
  input: { userId: string },
): AccountPurgeResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  const byTable = new Map(
    SUBSCRIPTIONS_ACCOUNT_REGISTRY.map((row) => [row.table, row]),
  )
  const order: SubscriptionsAccountTableName[] = [
    'sf_sub_seats',
    'sf_sub_periods',
    'sf_sub_plans',
    'sf_sub_upgrade_paths',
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
  bag: SubscriptionsAccountBag
  exportOwn: (userId: string) => AccountExportPayload | null
  hideOwned: (input: { userId: string; isStaff?: boolean }) => AccountHideResult
  purgeOwn: (input: { userId: string }) => AccountPurgeResult
  seedPlan: (row: AccountPlanRow) => void
  seedPeriod: (row: AccountPeriodRow) => void
  seedSeat: (row: AccountSeatRow) => void
  seedUpgradePath: (row: AccountUpgradePathRow) => void
  countOwnedPeriods: (userId: string) => number
  countOwnedSeats: (userId: string) => number
} {
  const bag = emptyBag()
  const now = opts?.now ?? (() => new Date())

  return {
    bag,
    exportOwn: (userId) =>
      exportOwnSubscriptionsRecord(bag, userId, { now: now() }),
    hideOwned: (input) => {
      opts?.onHide?.(input.userId.trim())
      return hideOwnedSubscriptionsContent(bag, input, { now: now() })
    },
    purgeOwn: (input) => {
      opts?.onPurge?.(input.userId.trim())
      return purgeOwnSubscriptionsRecord(bag, input)
    },
    seedPlan: (row) => {
      bag.plans.set(row.id, row)
    },
    seedPeriod: (row) => {
      bag.periods.set(row.id, row)
    },
    seedSeat: (row) => {
      bag.seats.set(row.id, row)
    },
    seedUpgradePath: (row) => {
      bag.upgradePaths.set(row.id, row)
    },
    countOwnedPeriods: (userId) =>
      [...bag.periods.values()].filter((row) => row.userId === userId).length,
    countOwnedSeats: (userId) =>
      [...bag.seats.values()].filter((row) => row.userId === userId).length,
  }
}
