/**
 * product:events account doors — DB path for export / hide / purge.
 *
 * Exposed on `@/modules/events/api.server` for `loadModuleDoor('events-api-server')`.
 * Hide keeps rows. Purge deletes this user’s Events rows (Core retention only).
 * Site catalogs (`sf_event_categories`, `sf_event_parties`) stay.
 */

import 'server-only'

import { eq, inArray, or } from 'drizzle-orm'

import { db } from '@/core/db'
import {
  sfEventMembershipAwards,
  sfEventMembershipBooks,
  sfEventMembershipLevels,
  sfEventMembershipRules,
  sfEventOrganizerManagers,
  sfEventRegistrations,
  sfEventTicketTiers,
  sfEvents,
  sfVenues,
} from '@/modules/events/schema'

import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  EventsAccountTableName,
} from './account'
import { EVENTS_ACCOUNT_TABLE_NAMES } from './account'

function emptyTables(): Record<EventsAccountTableName, unknown[]> {
  const tables = {} as Record<EventsAccountTableName, unknown[]>
  for (const name of EVENTS_ACCOUNT_TABLE_NAMES) {
    tables[name] = []
  }
  return tables
}

function redactEventExport<T extends { accessPasswordHash?: string | null }>(
  row: T,
): T {
  if (!row.accessPasswordHash) return row
  return { ...row, accessPasswordHash: '' }
}

function isMissingEventsRelation(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error)
  return /sf_venues|sf_events|sf_event_|does not exist|relation/i.test(msg)
}

/**
 * Export this member’s Events rows for account download.
 * Null when userId is empty. Empty tables when Events tables are missing.
 */
export async function exportOwnEventsRecordFromDb(
  userId: string,
  opts?: { now?: Date },
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = emptyTables()

  try {
    tables.sf_event_categories = []
    tables.sf_event_parties = []

    tables.sf_venues = await db
      .select()
      .from(sfVenues)
      .where(eq(sfVenues.ownerUserId, id))

    tables.sf_events = (
      await db
        .select()
        .from(sfEvents)
        .where(or(eq(sfEvents.organizerUserId, id), eq(sfEvents.merchantUserId, id)))
    ).map(redactEventExport)

    const organizedIds = (
      await db
        .select({ id: sfEvents.id })
        .from(sfEvents)
        .where(eq(sfEvents.organizerUserId, id))
    ).map((row) => row.id)
    const exportedEventIds = (tables.sf_events as { id: string }[]).map((row) => row.id)

    tables.sf_event_organizer_managers = await db
      .select()
      .from(sfEventOrganizerManagers)
      .where(
        or(
          eq(sfEventOrganizerManagers.organizerUserId, id),
          eq(sfEventOrganizerManagers.managerUserId, id),
        ),
      )

    tables.sf_event_ticket_tiers =
      exportedEventIds.length > 0
        ? await db
            .select()
            .from(sfEventTicketTiers)
            .where(inArray(sfEventTicketTiers.eventId, exportedEventIds))
        : []

    tables.sf_event_registrations =
      organizedIds.length > 0
        ? await db
            .select()
            .from(sfEventRegistrations)
            .where(
              or(
                eq(sfEventRegistrations.userId, id),
                inArray(sfEventRegistrations.eventId, organizedIds),
              ),
            )
        : await db
            .select()
            .from(sfEventRegistrations)
            .where(eq(sfEventRegistrations.userId, id))

    tables.sf_event_membership_books = await db
      .select()
      .from(sfEventMembershipBooks)
      .where(eq(sfEventMembershipBooks.organizerUserId, id))

    const bookIds = (tables.sf_event_membership_books as { id: string }[]).map(
      (row) => row.id,
    )

    tables.sf_event_membership_rules =
      bookIds.length > 0
        ? await db
            .select()
            .from(sfEventMembershipRules)
            .where(inArray(sfEventMembershipRules.bookId, bookIds))
        : []
    tables.sf_event_membership_levels =
      bookIds.length > 0
        ? await db
            .select()
            .from(sfEventMembershipLevels)
            .where(inArray(sfEventMembershipLevels.bookId, bookIds))
        : []
    tables.sf_event_membership_awards =
      bookIds.length > 0
        ? await db
            .select()
            .from(sfEventMembershipAwards)
            .where(
              or(
                eq(sfEventMembershipAwards.userId, id),
                inArray(sfEventMembershipAwards.bookId, bookIds),
              ),
            )
        : await db
            .select()
            .from(sfEventMembershipAwards)
            .where(eq(sfEventMembershipAwards.userId, id))
  } catch (error) {
    if (isMissingEventsRelation(error)) {
      return { exportedAt: now.toISOString(), userId: id, tables: emptyTables() }
    }
    throw error
  }

  return { exportedAt: now.toISOString(), userId: id, tables }
}

/**
 * Member / Core hide door. Keeps every Events row.
 * Never calls purge. Staff accounts are refused.
 */
export async function hideOwnedEventsContentInDb(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s Events rows.
 * Not invoked by hideOwnedEventsContent. Site catalogs stay.
 */
export async function purgeOwnEventsRecordFromDb(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  try {
    await db.transaction(async (tx) => {
      const organizedIds = (
        await tx
          .select({ id: sfEvents.id })
          .from(sfEvents)
          .where(eq(sfEvents.organizerUserId, userId))
      ).map((row) => row.id)

      const bookIds = (
        await tx
          .select({ id: sfEventMembershipBooks.id })
          .from(sfEventMembershipBooks)
          .where(eq(sfEventMembershipBooks.organizerUserId, userId))
      ).map((row) => row.id)

      if (bookIds.length > 0) {
        await tx
          .delete(sfEventMembershipAwards)
          .where(
            or(
              eq(sfEventMembershipAwards.userId, userId),
              inArray(sfEventMembershipAwards.bookId, bookIds),
            ),
          )
        await tx
          .delete(sfEventMembershipLevels)
          .where(inArray(sfEventMembershipLevels.bookId, bookIds))
        await tx
          .delete(sfEventMembershipRules)
          .where(inArray(sfEventMembershipRules.bookId, bookIds))
        await tx
          .delete(sfEventMembershipBooks)
          .where(inArray(sfEventMembershipBooks.id, bookIds))
      } else {
        await tx
          .delete(sfEventMembershipAwards)
          .where(eq(sfEventMembershipAwards.userId, userId))
      }

      if (organizedIds.length > 0) {
        await tx
          .delete(sfEventRegistrations)
          .where(
            or(
              eq(sfEventRegistrations.userId, userId),
              inArray(sfEventRegistrations.eventId, organizedIds),
            ),
          )
        await tx
          .delete(sfEventTicketTiers)
          .where(inArray(sfEventTicketTiers.eventId, organizedIds))
      } else {
        await tx
          .delete(sfEventRegistrations)
          .where(eq(sfEventRegistrations.userId, userId))
      }

      await tx
        .delete(sfEventOrganizerManagers)
        .where(
          or(
            eq(sfEventOrganizerManagers.organizerUserId, userId),
            eq(sfEventOrganizerManagers.managerUserId, userId),
          ),
        )

      if (organizedIds.length > 0) {
        await tx.delete(sfEvents).where(inArray(sfEvents.id, organizedIds))
      }

      await tx
        .update(sfEvents)
        .set({ merchantUserId: null })
        .where(eq(sfEvents.merchantUserId, userId))

      const ownedVenueIds = (
        await tx
          .select({ id: sfVenues.id })
          .from(sfVenues)
          .where(eq(sfVenues.ownerUserId, userId))
      ).map((row) => row.id)

      if (ownedVenueIds.length > 0) {
        const stillUsed = new Set(
          (
            await tx
              .select({ venueId: sfEvents.venueId })
              .from(sfEvents)
              .where(inArray(sfEvents.venueId, ownedVenueIds))
          )
            .map((row) => row.venueId)
            .filter((id): id is string => Boolean(id)),
        )
        const removable = ownedVenueIds.filter((id) => !stillUsed.has(id))
        if (removable.length > 0) {
          await tx.delete(sfVenues).where(inArray(sfVenues.id, removable))
        }
      }
    })
  } catch (error) {
    if (isMissingEventsRelation(error)) {
      return { ok: false, reason: 'not_found' }
    }
    throw error
  }

  return { ok: true, purged: true }
}
