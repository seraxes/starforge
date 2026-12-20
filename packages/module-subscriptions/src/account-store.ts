/**
 * product:subscriptions account doors — DB path for export / hide / purge.
 *
 * Exposed on `@/modules/subscriptions/api.server` for `loadModuleDoor('subscriptions-api-server')`.
 * Hide keeps rows. Purge deletes this user’s Subscriptions rows (Core retention only).
 */

import 'server-only'

import { eq, inArray, or } from 'drizzle-orm'

import { db } from '@/core/db'

import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  SubscriptionsAccountTableName,
} from './account'
import { SUBSCRIPTIONS_ACCOUNT_TABLE_NAMES } from './account'
import { sfSubPeriods, sfSubSeats } from '@/modules/subscriptions/schema'

function emptyTables(): Record<SubscriptionsAccountTableName, unknown[]> {
  const tables = {} as Record<SubscriptionsAccountTableName, unknown[]>
  for (const name of SUBSCRIPTIONS_ACCOUNT_TABLE_NAMES) {
    tables[name] = []
  }
  return tables
}

function isMissingSubscriptionsRelation(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error)
  return /sf_sub_|does not exist|relation/i.test(msg)
}

/**
 * Export this member’s Subscriptions rows for account download.
 * Null when userId is empty. Empty tables when Subscriptions tables are missing.
 */
export async function exportOwnSubscriptionsRecordFromDb(
  userId: string,
  opts?: { now?: Date },
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = emptyTables()

  try {
    tables.sf_sub_plans = []
    tables.sf_sub_upgrade_paths = []

    tables.sf_sub_periods = await db
      .select()
      .from(sfSubPeriods)
      .where(eq(sfSubPeriods.userId, id))

    const ownedPeriodIds = (tables.sf_sub_periods as { id: string }[]).map(
      (row) => row.id,
    )

    tables.sf_sub_seats =
      ownedPeriodIds.length > 0
        ? await db
            .select()
            .from(sfSubSeats)
            .where(
              or(
                eq(sfSubSeats.userId, id),
                inArray(sfSubSeats.periodId, ownedPeriodIds),
              ),
            )
        : await db.select().from(sfSubSeats).where(eq(sfSubSeats.userId, id))
  } catch (error) {
    if (isMissingSubscriptionsRelation(error)) {
      return { exportedAt: now.toISOString(), userId: id, tables: emptyTables() }
    }
    throw error
  }

  return { exportedAt: now.toISOString(), userId: id, tables }
}

/**
 * Member / Core hide door. Keeps every Subscriptions row.
 * Never calls purge. Staff accounts are refused.
 */
export async function hideOwnedSubscriptionsContentInDb(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s Subscriptions rows.
 * Not invoked by hideOwnedSubscriptionsContent.
 */
export async function purgeOwnSubscriptionsRecordFromDb(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  try {
    await db.transaction(async (tx) => {
      const ownedPeriodIds = (
        await tx
          .select({ id: sfSubPeriods.id })
          .from(sfSubPeriods)
          .where(eq(sfSubPeriods.userId, userId))
      ).map((row) => row.id)

      if (ownedPeriodIds.length > 0) {
        await tx
          .delete(sfSubSeats)
          .where(
            or(
              eq(sfSubSeats.userId, userId),
              inArray(sfSubSeats.periodId, ownedPeriodIds),
            ),
          )
        await tx.delete(sfSubPeriods).where(inArray(sfSubPeriods.id, ownedPeriodIds))
      } else {
        await tx.delete(sfSubSeats).where(eq(sfSubSeats.userId, userId))
      }
    })
  } catch (error) {
    if (isMissingSubscriptionsRelation(error)) {
      return { ok: false, reason: 'not_found' }
    }
    throw error
  }

  return { ok: true, purged: true }
}
