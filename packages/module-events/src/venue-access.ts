/**
 * Venue write decide and event-picker law.
 * Pure helpers stay client-safe so unit tests do not need a database.
 *
 * Staff may manage any place. An organizer manages own fields and avenues.
 * Managers pick those places on an event; they do not add or edit them.
 */

import {
  isOrganizerPlaceKind,
  type OrganizerPlaceKind,
  type VenueKind,
} from './types'

export type VenueManageDecideInput = {
  isStaff: boolean
  viewerUserId: string | null | undefined
  ownerUserId: string | null | undefined
}

export type VenueCreateDecideInput = {
  isStaff: boolean
  hasEventsManage: boolean
}

export type EventPickerVenue = {
  id: string
  name: string
  kind: VenueKind | string
  ownerUserId: string | null | undefined
}

function trimId(raw: string | null | undefined): string {
  return String(raw ?? '').trim()
}

export function venueKindLabel(kind: unknown): string {
  if (kind === 'field') return 'Field'
  if (kind === 'avenue') return 'Avenue'
  return 'Venue'
}

/** Empty owner = site venue. */
export function venueIsSitePlace(ownerUserId: string | null | undefined): boolean {
  return trimId(ownerUserId) === ''
}

/**
 * Manage a place: staff, or venue `ownerUserId` equals the viewer.
 * Managers pick; they do not add or edit those places.
 */
export function decideViewerMayManageVenue(input: VenueManageDecideInput): boolean {
  if (input.isStaff) return true
  const viewerUserId = trimId(input.viewerUserId)
  const ownerUserId = trimId(input.ownerUserId)
  if (!viewerUserId || !ownerUserId) return false
  return viewerUserId === ownerUserId
}

/** Add a field or avenue: staff, or a member with `events.manage`. */
export function decideViewerMayCreateOrganizerPlace(
  input: VenueCreateDecideInput,
): boolean {
  return Boolean(input.isStaff || input.hasEventsManage)
}

/** Public fields-and-avenues desk: same grant as create. Managers stay out. */
export function decideViewerMayOpenVenuesDesk(
  input: VenueCreateDecideInput,
): boolean {
  return decideViewerMayCreateOrganizerPlace(input)
}

export function parseOrganizerPlaceKind(
  raw: unknown,
): OrganizerPlaceKind | null {
  return isOrganizerPlaceKind(raw) ? raw : null
}

export function organizerPlaceCreateInput(input: {
  viewerUserId: string
  kind: unknown
}): { kind: OrganizerPlaceKind; ownerUserId: string } | { error: string } {
  const ownerUserId = trimId(input.viewerUserId)
  if (!ownerUserId) return { error: 'Sign in to add a field or avenue.' }
  const kind = parseOrganizerPlaceKind(input.kind)
  if (!kind) return { error: 'Choose Field or Avenue.' }
  return { kind, ownerUserId }
}

/**
 * Event picker: published site venues (empty owner) plus that organizer’s
 * fields and avenues. Another organizer’s places stay out.
 */
export function venueAppearsInEventPicker(input: {
  ownerUserId: string | null | undefined
  kind: unknown
  organizerUserId: string | null | undefined
}): boolean {
  if (venueIsSitePlace(input.ownerUserId)) return true
  const organizerUserId = trimId(input.organizerUserId)
  if (!organizerUserId) return false
  if (trimId(input.ownerUserId) !== organizerUserId) return false
  return isOrganizerPlaceKind(input.kind)
}

export function filterEventPickerVenues<T extends EventPickerVenue>(
  venues: readonly T[],
  organizerUserId: string | null | undefined,
): T[] {
  return venues.filter((venue) =>
    venueAppearsInEventPicker({
      ownerUserId: venue.ownerUserId,
      kind: venue.kind,
      organizerUserId,
    }),
  )
}

/** Delete refused while an event still uses the place. */
export function decideDeleteVenue(input: { eventCount: number }):
  | { ok: true }
  | { error: string } {
  if (input.eventCount > 0) {
    return { error: 'This place is still used by an event.' }
  }
  return { ok: true }
}
