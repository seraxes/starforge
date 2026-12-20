/**
 * product:events account doors — export / hide / purge.
 *
 * Core calls these through `loadModuleDoor('events-api-server')`.
 * Hide keeps every registered table’s rows. Purge runs only when Core asks
 * after retention + final approval. This pack does not own the one-year clock.
 * A staff account is refused by the member hide flow (`staff_account`).
 *
 * Public absence while retained uses Core `sf_users.hiddenAt`.
 */

import type { MembershipAwardRecord, MembershipBookRecord, MembershipLevelRecord, MembershipRuleRecord } from './membership-books'
import type { EventRegistrationRecord } from './registrations'
import type { TicketTierRecord } from './tiers'
import type {
  EventCategoryRecord,
  EventPartyRecord,
  EventRecord,
  VenueRecord,
} from './types'

/** Every table Events owns must appear here with export, hide, and purge. */
export const EVENTS_ACCOUNT_TABLE_NAMES = [
  'sf_venues',
  'sf_event_categories',
  'sf_events',
  'sf_event_organizer_managers',
  'sf_event_parties',
  'sf_event_ticket_tiers',
  'sf_event_registrations',
  'sf_event_membership_books',
  'sf_event_membership_rules',
  'sf_event_membership_levels',
  'sf_event_membership_awards',
] as const

export type EventsAccountTableName = (typeof EVENTS_ACCOUNT_TABLE_NAMES)[number]

export type AccountVenueRow = VenueRecord
export type AccountCategoryRow = EventCategoryRecord
export type AccountEventRow = EventRecord
export type AccountOrganizerManagerRow = {
  organizerUserId: string
  managerUserId: string
}
export type AccountPartyRow = EventPartyRecord
export type AccountTicketTierRow = TicketTierRecord
export type AccountRegistrationRow = EventRegistrationRecord
export type AccountMembershipBookRow = MembershipBookRecord
export type AccountMembershipRuleRow = MembershipRuleRecord
export type AccountMembershipLevelRow = MembershipLevelRecord
export type AccountMembershipAwardRow = MembershipAwardRecord

export type EventsAccountBag = {
  venues: Map<string, AccountVenueRow>
  categories: Map<string, AccountCategoryRow>
  events: Map<string, AccountEventRow>
  organizerManagers: Map<string, AccountOrganizerManagerRow>
  parties: Map<string, AccountPartyRow>
  ticketTiers: Map<string, AccountTicketTierRow>
  registrations: Map<string, AccountRegistrationRow>
  membershipBooks: Map<string, AccountMembershipBookRow>
  membershipRules: Map<string, AccountMembershipRuleRow>
  membershipLevels: Map<string, AccountMembershipLevelRow>
  membershipAwards: Map<string, AccountMembershipAwardRow>
}

export type EventsAccountTableHandlers = {
  table: EventsAccountTableName
  exportRows: (bag: EventsAccountBag, userId: string) => unknown[]
  /** Must keep rows. */
  hide: (bag: EventsAccountBag, userId: string, now: Date) => void
  /** Hard-delete this user’s rows from the table. */
  purge: (bag: EventsAccountBag, userId: string) => void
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
  tables: Record<EventsAccountTableName, unknown[]>
}

/** Parse `pgTable('…')` names from Events schema.ts source text. */
export function listEventsTablesFromSchemaSource(source: string): string[] {
  const found = new Set<string>()
  for (const match of source.matchAll(/pgTable\(\s*['"]([a-z0-9_]+)['"]/g)) {
    const name = match[1]
    if (name) found.add(name)
  }
  return [...found].sort()
}

export function listRegisteredEventsAccountTables(): EventsAccountTableName[] {
  return [...EVENTS_ACCOUNT_TABLE_NAMES]
}

export function organizerManagerKey(row: AccountOrganizerManagerRow): string {
  return `${row.organizerUserId}\0${row.managerUserId}`
}

function emptyBag(): EventsAccountBag {
  return {
    venues: new Map(),
    categories: new Map(),
    events: new Map(),
    organizerManagers: new Map(),
    parties: new Map(),
    ticketTiers: new Map(),
    registrations: new Map(),
    membershipBooks: new Map(),
    membershipRules: new Map(),
    membershipLevels: new Map(),
    membershipAwards: new Map(),
  }
}

function ownedVenueIds(bag: EventsAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.venues.values()]
      .filter((row) => row.ownerUserId === userId)
      .map((row) => row.id),
  )
}

function organizedEventIds(bag: EventsAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.events.values()]
      .filter((row) => row.organizerUserId === userId)
      .map((row) => row.id),
  )
}

function exportedEventIds(bag: EventsAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.events.values()]
      .filter(
        (row) => row.organizerUserId === userId || row.merchantUserId === userId,
      )
      .map((row) => row.id),
  )
}

function ownedBookIds(bag: EventsAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.membershipBooks.values()]
      .filter((row) => row.organizerUserId === userId)
      .map((row) => row.id),
  )
}

/** Registry: one entry per Events-owned table with export / hide / purge. */
export const EVENTS_ACCOUNT_REGISTRY: readonly EventsAccountTableHandlers[] = [
  {
    table: 'sf_venues',
    exportRows: (bag, userId) =>
      [...bag.venues.values()].filter((row) => row.ownerUserId === userId),
    hide: () => {
      /* keep rows — public absence uses Core sf_users.hiddenAt */
    },
    purge: (bag, userId) => {
      const owned = ownedVenueIds(bag, userId)
      const stillUsed = new Set(
        [...bag.events.values()]
          .map((row) => row.venueId)
          .filter((id) => id && owned.has(id)),
      )
      for (const id of owned) {
        if (!stillUsed.has(id)) bag.venues.delete(id)
      }
    },
  },
  {
    table: 'sf_event_categories',
    exportRows: () => [],
    hide: () => {
      /* site catalog — keep */
    },
    purge: () => {
      /* site catalog — not purged with a member */
    },
  },
  {
    table: 'sf_events',
    exportRows: (bag, userId) =>
      [...bag.events.values()].filter(
        (row) => row.organizerUserId === userId || row.merchantUserId === userId,
      ),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.events) {
        if (row.organizerUserId === userId) {
          bag.events.delete(id)
          continue
        }
        if (row.merchantUserId === userId) {
          bag.events.set(id, { ...row, merchantUserId: '' })
        }
      }
    },
  },
  {
    table: 'sf_event_organizer_managers',
    exportRows: (bag, userId) =>
      [...bag.organizerManagers.values()].filter(
        (row) => row.organizerUserId === userId || row.managerUserId === userId,
      ),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.organizerManagers) {
        if (row.organizerUserId === userId || row.managerUserId === userId) {
          bag.organizerManagers.delete(id)
        }
      }
    },
  },
  {
    table: 'sf_event_parties',
    exportRows: () => [],
    hide: () => {
      /* site catalog — keep */
    },
    purge: () => {
      /* site catalog — not purged with a member */
    },
  },
  {
    table: 'sf_event_ticket_tiers',
    exportRows: (bag, userId) => {
      const events = exportedEventIds(bag, userId)
      return [...bag.ticketTiers.values()].filter((row) => events.has(row.eventId))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const owned = organizedEventIds(bag, userId)
      for (const [id, row] of bag.ticketTiers) {
        if (owned.has(row.eventId)) bag.ticketTiers.delete(id)
      }
    },
  },
  {
    table: 'sf_event_registrations',
    exportRows: (bag, userId) => {
      const owned = organizedEventIds(bag, userId)
      return [...bag.registrations.values()].filter(
        (row) => row.userId === userId || owned.has(row.eventId),
      )
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const owned = organizedEventIds(bag, userId)
      for (const [id, row] of bag.registrations) {
        if (row.userId === userId || owned.has(row.eventId)) {
          bag.registrations.delete(id)
        }
      }
    },
  },
  {
    table: 'sf_event_membership_books',
    exportRows: (bag, userId) =>
      [...bag.membershipBooks.values()].filter((row) => row.organizerUserId === userId),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.membershipBooks) {
        if (row.organizerUserId === userId) bag.membershipBooks.delete(id)
      }
    },
  },
  {
    table: 'sf_event_membership_rules',
    exportRows: (bag, userId) => {
      const books = ownedBookIds(bag, userId)
      return [...bag.membershipRules.values()].filter((row) => books.has(row.bookId))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const books = ownedBookIds(bag, userId)
      for (const [id, row] of bag.membershipRules) {
        if (books.has(row.bookId)) bag.membershipRules.delete(id)
      }
    },
  },
  {
    table: 'sf_event_membership_levels',
    exportRows: (bag, userId) => {
      const books = ownedBookIds(bag, userId)
      return [...bag.membershipLevels.values()].filter((row) => books.has(row.bookId))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const books = ownedBookIds(bag, userId)
      for (const [id, row] of bag.membershipLevels) {
        if (books.has(row.bookId)) bag.membershipLevels.delete(id)
      }
    },
  },
  {
    table: 'sf_event_membership_awards',
    exportRows: (bag, userId) => {
      const books = ownedBookIds(bag, userId)
      return [...bag.membershipAwards.values()].filter(
        (row) => row.userId === userId || books.has(row.bookId),
      )
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const books = ownedBookIds(bag, userId)
      for (const [id, row] of bag.membershipAwards) {
        if (row.userId === userId || books.has(row.bookId)) {
          bag.membershipAwards.delete(id)
        }
      }
    },
  },
]

/**
 * GDPR-style export of this member’s Events rows.
 * Returns null when userId is empty (caller treats as omit).
 */
export function exportOwnEventsRecord(
  bag: EventsAccountBag,
  userId: string,
  opts?: { now?: Date },
): AccountExportPayload | null {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = {} as Record<EventsAccountTableName, unknown[]>
  for (const handlers of EVENTS_ACCOUNT_REGISTRY) {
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
export function hideOwnedEventsContent(
  bag: EventsAccountBag,
  input: { userId: string; isStaff?: boolean },
  opts?: { now?: Date },
): AccountHideResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }

  const now = opts?.now ?? new Date()
  for (const handlers of EVENTS_ACCOUNT_REGISTRY) {
    handlers.hide(bag, userId, now)
  }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s rows from every registered table.
 * Not called by the member hide flow. Child tables run before parents so ownership is known.
 */
export function purgeOwnEventsRecord(
  bag: EventsAccountBag,
  input: { userId: string },
): AccountPurgeResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  const byTable = new Map(EVENTS_ACCOUNT_REGISTRY.map((row) => [row.table, row]))
  const order: EventsAccountTableName[] = [
    'sf_event_membership_awards',
    'sf_event_membership_levels',
    'sf_event_membership_rules',
    'sf_event_membership_books',
    'sf_event_registrations',
    'sf_event_ticket_tiers',
    'sf_event_organizer_managers',
    'sf_events',
    'sf_venues',
    'sf_event_categories',
    'sf_event_parties',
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
  bag: EventsAccountBag
  exportOwn: (userId: string) => AccountExportPayload | null
  hideOwned: (input: { userId: string; isStaff?: boolean }) => AccountHideResult
  purgeOwn: (input: { userId: string }) => AccountPurgeResult
  seedVenue: (row: AccountVenueRow) => void
  seedCategory: (row: AccountCategoryRow) => void
  seedParty: (row: AccountPartyRow) => void
  seedEvent: (row: AccountEventRow) => void
  seedTicketTier: (row: AccountTicketTierRow) => void
  seedRegistration: (row: AccountRegistrationRow) => void
  seedOrganizerManager: (row: AccountOrganizerManagerRow) => void
  seedMembershipBook: (row: AccountMembershipBookRow) => void
  seedMembershipAward: (row: AccountMembershipAwardRow) => void
  countOwnedEvents: (userId: string) => number
  countOwnedRegistrations: (userId: string) => number
} {
  const bag = emptyBag()
  const now = opts?.now ?? (() => new Date())

  return {
    bag,
    exportOwn: (userId) => exportOwnEventsRecord(bag, userId, { now: now() }),
    hideOwned: (input) => {
      opts?.onHide?.(input.userId.trim())
      return hideOwnedEventsContent(bag, input, { now: now() })
    },
    purgeOwn: (input) => {
      opts?.onPurge?.(input.userId.trim())
      return purgeOwnEventsRecord(bag, input)
    },
    seedVenue: (row) => {
      bag.venues.set(row.id, row)
    },
    seedCategory: (row) => {
      bag.categories.set(row.id, row)
    },
    seedParty: (row) => {
      bag.parties.set(row.id, row)
    },
    seedEvent: (row) => {
      bag.events.set(row.id, row)
    },
    seedTicketTier: (row) => {
      bag.ticketTiers.set(row.id, row)
    },
    seedRegistration: (row) => {
      bag.registrations.set(row.id, row)
    },
    seedOrganizerManager: (row) => {
      bag.organizerManagers.set(organizerManagerKey(row), row)
    },
    seedMembershipBook: (row) => {
      bag.membershipBooks.set(row.id, row)
    },
    seedMembershipAward: (row) => {
      bag.membershipAwards.set(row.id, row)
    },
    countOwnedEvents: (userId) =>
      [...bag.events.values()].filter((row) => row.organizerUserId === userId).length,
    countOwnedRegistrations: (userId) =>
      [...bag.registrations.values()].filter((row) => row.userId === userId).length,
  }
}
