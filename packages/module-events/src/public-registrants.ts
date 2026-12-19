/**
 * Public event-page registrant desk helpers.
 * Client-safe so unit tests do not need a database.
 *
 * Identity (handle / display name) is resolved through Profiles at read time.
 * Registration rows keep userId only — never a copied handle.
 */

import { decideViewerMayEditEvent } from './edit-access'
import { isAdminRegistrationStatus } from './registration-status'

export const PUBLIC_REGISTRANT_STATUSES = [
  'registered',
  'pending',
  'waitlisted',
  'cancelled',
] as const

export type PublicRegistrantStatus = (typeof PUBLIC_REGISTRANT_STATUSES)[number]

export const PUBLIC_REGISTRANT_ATTENDANCES = [
  'in_person',
  'online',
  'hybrid',
] as const

function trimId(raw: string | null | undefined): string {
  return String(raw ?? '').trim()
}

/** Desk is on the public event page only when viewerMayEditEvent. */
export function decidePublicRegistrantDeskVisible(mayEditEvent: boolean): boolean {
  return Boolean(mayEditEvent)
}

/** Organizer and standing-team manager both use the desk. Stranger does not. */
export function decidePublicRegistrantDeskForViewer(input: {
  isStaff: boolean
  viewerUserId: string | null | undefined
  organizerUserId: string | null | undefined
  standingManagerIds: readonly string[]
}): boolean {
  return decidePublicRegistrantDeskVisible(decideViewerMayEditEvent(input))
}

/**
 * Edit / check-in / status writes stay on this event.
 * A registration from another event is refused.
 */
export function decidePublicRegistrationOnEvent(input: {
  registrationEventId: string | null | undefined
  pageEventId: string | null | undefined
}): boolean {
  const registrationEventId = trimId(input.registrationEventId)
  const pageEventId = trimId(input.pageEventId)
  return Boolean(registrationEventId && pageEventId && registrationEventId === pageEventId)
}

export function isPublicRegistrantStatus(
  value: unknown,
): value is PublicRegistrantStatus {
  return isAdminRegistrationStatus(value)
}

/** Match a desk query against registration name / email and Profiles handle. */
export function publicRegistrantSearchMatches(input: {
  query: string
  name?: string | null
  email?: string | null
  handle?: string | null
}): boolean {
  const q = input.query.trim().toLowerCase().replace(/^@/, '')
  if (!q) return true
  const fields = [input.name, input.email, input.handle].map((value) =>
    String(value ?? '')
      .trim()
      .toLowerCase(),
  )
  return fields.some((value) => value.includes(q))
}

export type PublicRegistrantLookupRow = {
  id: string
  eventId: string
  userId: string
}

/**
 * Find this member’s registration on THIS event.
 * Rows from another event are ignored.
 */
export function findRegistrationForUserOnThisEvent<T extends PublicRegistrantLookupRow>(
  rows: readonly T[],
  userId: string,
  eventId: string,
): T | null {
  const uid = trimId(userId)
  const eid = trimId(eventId)
  if (!uid || !eid) return null
  return (
    rows.find(
      (row) => trimId(row.userId) === uid && trimId(row.eventId) === eid,
    ) ?? null
  )
}

/** Search found the member and this event has no row → offer Add. */
export function decidePublicRegistrantOfferAdd(input: {
  userId: string | null | undefined
  registrationId: string | null | undefined
}): boolean {
  return Boolean(trimId(input.userId) && !trimId(input.registrationId))
}

export type PublicRegistrantDeskRow = {
  id: string
  userId: string
  name: string
  email: string
  handle: string
  guests: number
  attendance: string
  status: string
  ticketTierId: string
  ticketTierTitle: string
  notes: string
  checkedInAt: string | null
  /** Counted games on this organizer’s events. */
  games: number
  /** Counted visits to this organizer’s fields and avenues. */
  visits: number
  /** Highest awarded membership level title, or empty. */
  levelTitle: string
  /** Media id for that level’s badge. Empty = no image. */
  badgeMediaId: string
}

export type PublicRegistrantDeskTier = {
  id: string
  title: string
}

export type PublicRegistrantDeskData = {
  eventId: string
  rows: PublicRegistrantDeskRow[]
  tiers: PublicRegistrantDeskTier[]
}

export type PublicRegistrantSearchHit = {
  userId: string
  handle: string
  displayName: string
  registrationId: string
  name: string
  offerAdd: boolean
}
