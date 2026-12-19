/**
 * Events + venues persistence (product:events PR1).
 */

import 'server-only'

import { and, asc, count, eq, gte, inArray, isNull, lt, or } from 'drizzle-orm'

import { db } from '@/core/db'
import {
  canSeeNavAccessTags,
  normalizeAccessTags,
} from '@/core/acl/nav-access'
import type { AccessViewer } from '@/core/acl/types'
import { sanitizeRichHtml } from '@/modules/rich-editor/api.server'
import {
  EMPTY_TIER_PRICE_RULES,
  parseEventCurrency,
  parseOptionalMajor,
  parseTierPriceRules,
  type TierPriceRules,
} from './price-rules'

import { hashEventPassword } from './access-password'
import { assertRegistrationFormId, findEventCategoryById } from './categories'
import { parseEventHost } from './host'
import { notifyEventPublishedActivity } from './publish-social-activity'
import { sfEventOrganizerManagers, sfEvents, sfVenues } from '@/modules/events/schema'
import {
  listOrganizerIdsManagedBy,
  listStandingManagerIds,
  viewerIsEventsStaff,
  viewerMayCreateEvent,
  viewerMayEditEvent,
} from './edit-access-server'
import {
  expandSeriesStarts,
  occurrenceDateSuffix,
  parseEventSeriesPattern,
  type EventSeriesPattern,
} from './series'
import {
  EVENT_COVER_MEDIA_MAX,
  isEventCoverDisplayMode,
  isEventStatus,
  isOrganizerPlaceKind,
  parseVenueKind,
  type EventCoverDisplayMode,
  type EventRecord,
  type EventStatus,
  type VenueRecord,
} from './types'
import {
  decideDeleteVenue,
  filterEventPickerVenues,
  venueIsSitePlace,
} from './venue-access'

function mapVenue(row: typeof sfVenues.$inferSelect): VenueRecord {
  const gallery = Array.isArray(row.galleryMediaIds)
    ? row.galleryMediaIds.filter(
        (id): id is string => typeof id === 'string' && Boolean(id.trim()),
      )
    : []
  return {
    id: row.id,
    name: row.name?.trim() || 'Untitled venue',
    kind: parseVenueKind(row.kind, 'venue'),
    ownerUserId: (row.ownerUserId || '').trim(),
    address: row.address ?? '',
    description: row.description ?? '',
    latitude:
      typeof row.latitude === 'number' && Number.isFinite(row.latitude)
        ? row.latitude
        : null,
    longitude:
      typeof row.longitude === 'number' && Number.isFinite(row.longitude)
        ? row.longitude
        : null,
    coverMediaId: (row.coverMediaId || '').trim(),
    galleryMediaIds: gallery.map((id) => id.trim()).filter(Boolean),
    accessTags: normalizeAccessTags({ accessTags: row.accessTags }),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function parseOptionalCoord(raw: unknown, min: number, max: number): number | null {
  if (raw == null || raw === '') return null
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim())
  if (!Number.isFinite(n) || n < min || n > max) return null
  return n
}

function normalizeIdList(raw: unknown, max = 80): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const entry of raw) {
    const id = String(entry ?? '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
    if (out.length >= max) break
  }
  return out
}

function mapEvent(row: typeof sfEvents.$inferSelect): EventRecord {
  const gallery = Array.isArray(row.galleryMediaIds)
    ? row.galleryMediaIds.filter((id): id is string => typeof id === 'string' && Boolean(id.trim()))
    : []
  return {
    id: row.id,
    title: row.title?.trim() || 'Untitled event',
    slug: (row.slug || '').trim(),
    status: isEventStatus(row.status) ? row.status : 'draft',
    startsAt: row.startsAt ?? null,
    endsAt: row.endsAt ?? null,
    timezone: (row.timezone || 'UTC').trim() || 'UTC',
    currency: (row.currency || '').trim().toUpperCase(),
    price:
      typeof row.price === 'number' && Number.isFinite(row.price)
        ? Math.trunc(row.price)
        : null,
    priceRules: parseTierPriceRules(row.priceRules),
    venueId: (row.venueId || '').trim(),
    description: row.description ?? '',
    coverMediaId: (() => {
      const ids = normalizeCoverMediaIds(
        row.coverMediaIds,
        (row.coverMediaId || '').trim(),
      )
      return ids[0] || ''
    })(),
    coverMediaIds: normalizeCoverMediaIds(
      row.coverMediaIds,
      (row.coverMediaId || '').trim(),
    ),
    coverDisplayMode: isEventCoverDisplayMode(row.coverDisplayMode)
      ? row.coverDisplayMode
      : 'static',
    galleryMediaIds: gallery.map((id) => id.trim()).filter(Boolean),
    capacity:
      typeof row.capacity === 'number' && Number.isFinite(row.capacity) && row.capacity >= 0
        ? Math.floor(row.capacity)
        : null,
    waitlistEnabled: row.waitlistEnabled !== false,
    requireApproval: row.requireApproval === true,
    registrationOpensAt: row.registrationOpensAt ?? null,
    registrationClosesAt: row.registrationClosesAt ?? null,
    selfCancelEnabled: row.selfCancelEnabled === true,
    switchEnabled: row.switchEnabled === true,
    cancellationClosesAt: row.cancellationClosesAt ?? null,
    selfCancelRefund: row.selfCancelRefund === true,
    merchantUserId: (row.merchantUserId || '').trim(),
    organizerUserId: (row.organizerUserId || '').trim(),
    managerUserIds: normalizeIdList(row.managerUserIds),
    helperUserIds: normalizeIdList(row.helperUserIds),
    managerGroupIds: normalizeIdList(row.managerGroupIds),
    helperGroupIds: normalizeIdList(row.helperGroupIds),
    organizerPartyIds: normalizeIdList(row.organizerPartyIds),
    speakerPartyIds: normalizeIdList(row.speakerPartyIds),
    sponsorPartyIds: normalizeIdList(row.sponsorPartyIds),
    relatedEventIds: normalizeIdList(row.relatedEventIds),
    seriesId: (row.seriesId || '').trim(),
    seriesPattern: parseEventSeriesPattern(row.seriesPattern),
    signupNote: (row.signupNote || '').trim().slice(0, 4000),
    termsUrl: (row.termsUrl || '').trim().slice(0, 2000),
    listed: row.listed !== false,
    featured: row.featured === true,
    categoryId: (row.categoryId || '').trim(),
    registrationFormId: (row.registrationFormId || '').trim(),
    hasAccessPassword: Boolean((row.accessPasswordHash || '').trim()),
    accessTags: normalizeAccessTags({ accessTags: row.accessTags }),
    hostModule: (row.hostModule || '').trim(),
    hostKind: (row.hostKind || '').trim(),
    hostId: (row.hostId || '').trim(),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

/** Server-only: raw password hash for unlock verify (never send to client). */
export async function getEventAccessPasswordHash(
  eventId: string,
): Promise<string | null> {
  const trimmed = eventId.trim()
  if (!trimmed) return null
  try {
    const [row] = await db
      .select({ accessPasswordHash: sfEvents.accessPasswordHash })
      .from(sfEvents)
      .where(eq(sfEvents.id, trimmed))
      .limit(1)
    const hash = (row?.accessPasswordHash || '').trim()
    return hash || null
  } catch {
    return null
  }
}

function parseListedFlag(raw: unknown, fallback = true): boolean {
  if (raw === undefined || raw === null || raw === '') return fallback
  if (typeof raw === 'boolean') return raw
  const s = String(raw).trim().toLowerCase()
  if (s === '0' || s === 'false' || s === 'off' || s === 'no') return false
  if (s === '1' || s === 'true' || s === 'on' || s === 'yes') return true
  return fallback
}

function tableMissingMessage(error: unknown, table: string): string | null {
  const msg = error instanceof Error ? error.message : String(error)
  if (msg.includes(table) || /does not exist|relation/i.test(msg)) {
    return `${table} missing — run npm run db:migrate (or db:core:push).`
  }
  return null
}

function normalizeAccessTagsForDb(raw: unknown): string[] {
  const tags = normalizeAccessTags({ accessTags: raw })
  if (tags.length === 1 && tags[0] === 'public') return []
  return tags
}

function parseOptionalDate(raw: unknown): Date | null {
  if (raw == null) return null
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw
  }
  const s = String(raw).trim()
  if (!s) return null
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

function parseOptionalCapacity(raw: unknown): number | null {
  if (raw == null || raw === '') return null
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim())
  if (!Number.isFinite(n) || n < 0) return null
  return Math.floor(n)
}

function normalizeSlug(raw: unknown): string | null {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
  return s || null
}

function normalizeGalleryIds(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((id) => String(id ?? '').trim())
      .filter(Boolean)
      .slice(0, 40)
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as unknown
      if (Array.isArray(parsed)) return normalizeGalleryIds(parsed)
    } catch {
      /* comma-separated */
    }
    return raw
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 40)
  }
  return []
}

function normalizeCoverMediaIds(raw: unknown, fallbackPrimary = ''): string[] {
  let source: unknown = raw
  if (typeof raw === 'string' && raw.trim()) {
    try {
      source = JSON.parse(raw) as unknown
    } catch {
      source = raw.split(/[,;\n]+/)
    }
  }
  const fromList = normalizeIdList(source, EVENT_COVER_MEDIA_MAX)
  if (fromList.length > 0) return fromList
  const primary = fallbackPrimary.trim()
  return primary ? [primary] : []
}

function resolveCoverFields(input: {
  coverMediaId?: string
  coverMediaIds?: unknown
  coverDisplayMode?: unknown
}): {
  coverMediaId: string | null
  coverMediaIds: string[]
  coverDisplayMode: EventCoverDisplayMode
} {
  const coverMediaIds = normalizeCoverMediaIds(
    input.coverMediaIds,
    String(input.coverMediaId ?? ''),
  )
  const coverMediaId = coverMediaIds[0] || null
  const coverDisplayMode: EventCoverDisplayMode = isEventCoverDisplayMode(
    input.coverDisplayMode,
  )
    ? input.coverDisplayMode
    : 'static'
  return { coverMediaId, coverMediaIds, coverDisplayMode }
}

/* ─── Venues ─────────────────────────────────────────────────────────────── */

export async function listVenues(): Promise<VenueRecord[]> {
  try {
    const rows = await db
      .select()
      .from(sfVenues)
      .orderBy(asc(sfVenues.name), asc(sfVenues.id))
    return rows.map(mapVenue)
  } catch {
    return []
  }
}

/** Site venues the viewer may see. Empty owner = site. Empty access tags count as public. */
export async function listPublishedSiteVenues(
  viewer: AccessViewer,
): Promise<VenueRecord[]> {
  const venues = await listVenues()
  return venues.filter(
    (venue) =>
      venueIsSitePlace(venue.ownerUserId) &&
      canSeeNavAccessTags(venue.accessTags, viewer),
  )
}

/** Fields and avenues owned by one organizer. */
export async function listOrganizerPlaces(
  ownerUserId: string,
): Promise<VenueRecord[]> {
  const owner = ownerUserId.trim()
  if (!owner) return []
  const venues = await listVenues()
  return venues.filter(
    (venue) =>
      venue.ownerUserId === owner && isOrganizerPlaceKind(venue.kind),
  )
}

/** Public desk list: staff sees every field and avenue; an organizer sees own rows. */
export async function listPlacesForVenuesDesk(input: {
  isStaff: boolean
  ownerUserId: string
}): Promise<VenueRecord[]> {
  const venues = await listVenues()
  const places = venues.filter((venue) => isOrganizerPlaceKind(venue.kind))
  if (input.isStaff) return places
  const owner = input.ownerUserId.trim()
  if (!owner) return []
  return places.filter((venue) => venue.ownerUserId === owner)
}

/**
 * Event form picker: published site venues plus that organizer’s fields and avenues.
 * A manager editing that organizer’s event uses the same organizer id.
 */
export async function listEventPickerVenues(
  viewer: AccessViewer,
  organizerUserId: string,
): Promise<VenueRecord[]> {
  const [site, owned] = await Promise.all([
    listPublishedSiteVenues(viewer),
    listOrganizerPlaces(organizerUserId),
  ])
  const merged = [...site]
  const seen = new Set(site.map((venue) => venue.id))
  for (const venue of owned) {
    if (seen.has(venue.id)) continue
    seen.add(venue.id)
    merged.push(venue)
  }
  return filterEventPickerVenues(merged, organizerUserId)
}

export async function countEventsUsingVenue(venueId: string): Promise<number> {
  const id = venueId.trim()
  if (!id) return 0
  try {
    const [row] = await db
      .select({ n: count() })
      .from(sfEvents)
      .where(eq(sfEvents.venueId, id))
    return Number(row?.n ?? 0)
  } catch {
    return 0
  }
}

export async function findVenueById(id: string): Promise<VenueRecord | null> {
  const trimmed = id.trim()
  if (!trimmed) return null
  try {
    const [row] = await db
      .select()
      .from(sfVenues)
      .where(eq(sfVenues.id, trimmed))
      .limit(1)
    return row ? mapVenue(row) : null
  } catch {
    return null
  }
}

export type UpsertVenueInput = {
  id?: string
  name: string
  kind?: unknown
  ownerUserId?: unknown
  address?: string
  description?: string
  latitude?: unknown
  longitude?: unknown
  coverMediaId?: string
  galleryMediaIds?: unknown
  accessTags?: unknown
}

export async function createVenue(
  input: UpsertVenueInput,
): Promise<{ venue: VenueRecord } | { error: string }> {
  const name = input.name.trim().slice(0, 200) || 'Untitled venue'
  const kind = parseVenueKind(input.kind, 'venue')
  const ownerUserId = String(input.ownerUserId ?? '').trim()
  const address = (input.address || '').trim().slice(0, 2000)
  const description = (input.description || '').trim()
  const latitude = parseOptionalCoord(input.latitude, -90, 90)
  const longitude = parseOptionalCoord(input.longitude, -180, 180)
  const coverMediaId = (input.coverMediaId || '').trim() || null
  const galleryMediaIds = normalizeGalleryIds(input.galleryMediaIds)
  const accessTags = normalizeAccessTagsForDb(input.accessTags)
  const id = (input.id || '').trim() || crypto.randomUUID()

  try {
    await db.insert(sfVenues).values({
      id,
      name,
      kind,
      ownerUserId,
      address,
      description,
      latitude,
      longitude,
      coverMediaId,
      galleryMediaIds,
      accessTags,
    })
    const created = await findVenueById(id)
    if (!created) return { error: 'Venue created but could not be reloaded.' }
    return { venue: created }
  } catch (error) {
    const missing = tableMissingMessage(error, 'sf_venues')
    if (missing) return { error: missing }
    return {
      error: error instanceof Error ? error.message : 'Could not create venue.',
    }
  }
}

export async function updateVenue(
  input: UpsertVenueInput & { id: string },
): Promise<{ venue: VenueRecord } | { error: string }> {
  const id = input.id.trim()
  if (!id) return { error: 'Missing venue id.' }
  const current = await findVenueById(id)
  if (!current) return { error: 'Venue not found.' }

  const name = input.name.trim().slice(0, 200) || current.name
  const kind =
    input.kind !== undefined ? parseVenueKind(input.kind, current.kind) : current.kind
  const ownerUserId =
    input.ownerUserId !== undefined
      ? String(input.ownerUserId ?? '').trim()
      : current.ownerUserId
  const address = (input.address ?? current.address).trim().slice(0, 2000)
  const description =
    input.description !== undefined
      ? input.description.trim()
      : current.description
  const latitude =
    input.latitude !== undefined
      ? parseOptionalCoord(input.latitude, -90, 90)
      : current.latitude
  const longitude =
    input.longitude !== undefined
      ? parseOptionalCoord(input.longitude, -180, 180)
      : current.longitude
  const coverMediaId =
    input.coverMediaId !== undefined
      ? input.coverMediaId.trim() || null
      : current.coverMediaId || null
  const galleryMediaIds =
    input.galleryMediaIds !== undefined
      ? normalizeGalleryIds(input.galleryMediaIds)
      : current.galleryMediaIds
  const accessTags =
    input.accessTags !== undefined
      ? normalizeAccessTagsForDb(input.accessTags)
      : normalizeAccessTagsForDb(current.accessTags)

  try {
    await db
      .update(sfVenues)
      .set({
        name,
        kind,
        ownerUserId,
        address,
        description,
        latitude,
        longitude,
        coverMediaId,
        galleryMediaIds,
        accessTags,
      })
      .where(eq(sfVenues.id, id))
    const updated = await findVenueById(id)
    if (!updated) return { error: 'Venue updated but could not be reloaded.' }
    return { venue: updated }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Could not update venue.',
    }
  }
}

export async function deleteVenue(
  id: string,
): Promise<{ ok: true } | { error: string }> {
  const trimmed = id.trim()
  if (!trimmed) return { error: 'Missing venue id.' }
  const inUse = decideDeleteVenue({
    eventCount: await countEventsUsingVenue(trimmed),
  })
  if ('error' in inUse) return inUse
  try {
    await db.delete(sfVenues).where(eq(sfVenues.id, trimmed))
    return { ok: true }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Could not delete venue.',
    }
  }
}

/* ─── Events ─────────────────────────────────────────────────────────────── */

export async function listEvents(filter?: {
  status?: string
}): Promise<EventRecord[]> {
  try {
    const status = filter?.status?.trim()
    const rows =
      status && status !== 'all' && isEventStatus(status)
        ? await db
            .select()
            .from(sfEvents)
            .where(eq(sfEvents.status, status))
            .orderBy(asc(sfEvents.startsAt), asc(sfEvents.title), asc(sfEvents.id))
        : await db
            .select()
            .from(sfEvents)
            .orderBy(asc(sfEvents.startsAt), asc(sfEvents.title), asc(sfEvents.id))
    return rows.map(mapEvent)
  } catch {
    return []
  }
}

/** Events hosted by a pack entity (Social group/page). Missing host id → []. */
export async function listEventsForHost(host: {
  hostModule: string
  hostKind: string
  hostId: string
}): Promise<EventRecord[]> {
  const hostModule = host.hostModule.trim()
  const hostKind = host.hostKind.trim()
  const hostId = host.hostId.trim()
  if (!hostModule || !hostKind || !hostId) return []
  try {
    const rows = await db
      .select()
      .from(sfEvents)
      .where(
        and(
          eq(sfEvents.hostModule, hostModule),
          eq(sfEvents.hostKind, hostKind),
          eq(sfEvents.hostId, hostId),
        ),
      )
      .orderBy(asc(sfEvents.startsAt), asc(sfEvents.title), asc(sfEvents.id))
    return rows.map(mapEvent)
  } catch {
    return []
  }
}

export async function findEventById(id: string): Promise<EventRecord | null> {
  const trimmed = id.trim()
  if (!trimmed) return null
  try {
    const [row] = await db
      .select()
      .from(sfEvents)
      .where(eq(sfEvents.id, trimmed))
      .limit(1)
    return row ? mapEvent(row) : null
  } catch {
    return null
  }
}

export type UpsertEventInput = {
  id?: string
  title: string
  slug?: string
  status?: string
  startsAt?: unknown
  endsAt?: unknown
  timezone?: string
  /** ISO 4217. Empty inherits Payments site currency. */
  currency?: unknown
  /** Event base price. Empty clears. */
  price?: unknown
  priceRules?: TierPriceRules
  venueId?: string
  description?: string
  coverMediaId?: string
  coverMediaIds?: unknown
  coverDisplayMode?: unknown
  galleryMediaIds?: unknown
  capacity?: unknown
  waitlistEnabled?: unknown
  requireApproval?: unknown
  registrationOpensAt?: unknown
  registrationClosesAt?: unknown
  selfCancelEnabled?: unknown
  switchEnabled?: unknown
  cancellationClosesAt?: unknown
  selfCancelRefund?: unknown
  /** Premium merchant user collecting ticket payments (empty = site MoR). */
  merchantUserId?: unknown
  /** Member who owns this event. Empty = staff-owned. */
  organizerUserId?: unknown
  managerUserIds?: unknown
  helperUserIds?: unknown
  managerGroupIds?: unknown
  helperGroupIds?: unknown
  organizerPartyIds?: unknown
  speakerPartyIds?: unknown
  sponsorPartyIds?: unknown
  relatedEventIds?: unknown
  /** Series link — usually set by createEventSeries. */
  seriesId?: unknown
  seriesPattern?: EventSeriesPattern | null
  signupNote?: unknown
  termsUrl?: unknown
  listed?: unknown
  featured?: unknown
  categoryId?: unknown
  registrationFormId?: unknown
  /** Plaintext from admin form — hashed before persist; empty = leave unchanged on update. */
  accessPassword?: unknown
  clearAccessPassword?: unknown
  accessTags?: unknown
  /** Host pack id (e.g. product:social). Empty = standalone. */
  hostModule?: unknown
  /** Host kind: group | page when hosted. */
  hostKind?: unknown
  /** Host entity id. Required when any host field is set. */
  hostId?: unknown
  /**
   * Publisher for Social activity cards only — not a column on `sf_events`.
   * Passed from admin actions; series create/expand forwards it on each row.
   */
  actorUserId?: unknown
}

function parseOptionalIdList(raw: unknown): string[] {
  if (typeof raw === 'string') {
    const s = raw.trim()
    if (!s) return []
    try {
      return normalizeIdList(JSON.parse(s) as unknown)
    } catch {
      return normalizeIdList(s.split(/[,|\s]+/))
    }
  }
  return normalizeIdList(raw)
}

async function resolveCategoryId(
  raw: unknown,
): Promise<{ id: string | null } | { error: string }> {
  const id = String(raw ?? '').trim()
  if (!id) return { id: null }
  const category = await findEventCategoryById(id)
  if (!category) return { error: 'Selected category was not found.' }
  return { id }
}

export async function createEvent(
  input: UpsertEventInput,
): Promise<{ event: EventRecord } | { error: string }> {
  const title = input.title.trim().slice(0, 200) || 'Untitled event'
  const status: EventStatus = isEventStatus(input.status) ? input.status : 'draft'
  const timezone = (input.timezone || 'UTC').trim().slice(0, 80) || 'UTC'
  const currency = parseEventCurrency(input.currency)
  const price = parseOptionalMajor(input.price)
  const priceRules = input.priceRules ?? EMPTY_TIER_PRICE_RULES
  const venueId = (input.venueId || '').trim() || null
  const description = sanitizeRichHtml(input.description || '').slice(0, 50_000)
  const {
    coverMediaId,
    coverMediaIds,
    coverDisplayMode,
  } = resolveCoverFields({
    coverMediaId: input.coverMediaId,
    coverMediaIds: input.coverMediaIds,
    coverDisplayMode: input.coverDisplayMode,
  })
  const galleryMediaIds = normalizeGalleryIds(input.galleryMediaIds)
  const capacity = parseOptionalCapacity(input.capacity)
  const waitlistEnabled = parseListedFlag(input.waitlistEnabled, true)
  const requireApproval = parseListedFlag(input.requireApproval, false)
  const startsAt = parseOptionalDate(input.startsAt)
  const endsAt = parseOptionalDate(input.endsAt)
  const registrationOpensAt = parseOptionalDate(input.registrationOpensAt)
  const registrationClosesAt = parseOptionalDate(input.registrationClosesAt)
  const selfCancelEnabled = parseListedFlag(input.selfCancelEnabled, false)
  const switchEnabled = parseListedFlag(input.switchEnabled, false)
  const cancellationClosesAt = parseOptionalDate(input.cancellationClosesAt)
  const selfCancelRefund = parseListedFlag(input.selfCancelRefund, false)
  const merchantUserId = String(input.merchantUserId ?? '').trim() || null
  const organizerUserId = String(input.organizerUserId ?? '').trim()
  const managerUserIds = parseOptionalIdList(input.managerUserIds)
  const helperUserIds = parseOptionalIdList(input.helperUserIds)
  const managerGroupIds = parseOptionalIdList(input.managerGroupIds)
  const helperGroupIds = parseOptionalIdList(input.helperGroupIds)
  const organizerPartyIds = parseOptionalIdList(input.organizerPartyIds)
  const speakerPartyIds = parseOptionalIdList(input.speakerPartyIds)
  const sponsorPartyIds = parseOptionalIdList(input.sponsorPartyIds)
  const relatedEventIds = parseOptionalIdList(input.relatedEventIds).filter(
    (rid) => rid !== ((input.id || '').trim() || ''),
  )
  const seriesId = String(input.seriesId ?? '').trim() || null
  const seriesPattern =
    input.seriesPattern === undefined
      ? null
      : parseEventSeriesPattern(input.seriesPattern)
  const signupNote = String(input.signupNote ?? '').trim().slice(0, 4000)
  const termsUrl = String(input.termsUrl ?? '').trim().slice(0, 2000)
  const listed = parseListedFlag(input.listed, true)
  const featured = parseListedFlag(input.featured, false)
  const category = await resolveCategoryId(input.categoryId)
  if ('error' in category) return category
  const registrationForm = await assertRegistrationFormId(input.registrationFormId)
  if ('error' in registrationForm) return registrationForm
  const plainPassword = String(input.accessPassword ?? '')
  const accessPasswordHash =
    plainPassword.trim().length > 0 ? hashEventPassword(plainPassword.trim()) : null
  const slug = normalizeSlug(input.slug)
  const accessTags = normalizeAccessTagsForDb(input.accessTags)
  const hostParsed = parseEventHost({
    hostModule: input.hostModule,
    hostKind: input.hostKind,
    hostId: input.hostId,
  })
  if (!hostParsed.ok) return { error: hostParsed.error }
  const hostModule = hostParsed.host?.hostModule ?? ''
  const hostKind = hostParsed.host?.hostKind ?? ''
  const hostId = hostParsed.host?.hostId ?? ''
  const id = (input.id || '').trim() || crypto.randomUUID()

  if (startsAt && endsAt && endsAt.getTime() < startsAt.getTime()) {
    return { error: 'End time must be on or after start time.' }
  }
  if (
    registrationOpensAt &&
    registrationClosesAt &&
    registrationClosesAt.getTime() < registrationOpensAt.getTime()
  ) {
    return { error: 'Registration close must be on or after open.' }
  }
  if (venueId) {
    const venue = await findVenueById(venueId)
    if (!venue) return { error: 'Selected venue was not found.' }
  }

  try {
    await db.insert(sfEvents).values({
      id,
      title,
      slug,
      status,
      startsAt,
      endsAt,
      timezone,
      currency,
      price,
      priceRules,
      venueId,
      description,
      coverMediaId,
      coverMediaIds,
      coverDisplayMode,
      galleryMediaIds,
      capacity,
      waitlistEnabled,
      requireApproval,
      registrationOpensAt,
      registrationClosesAt,
      selfCancelEnabled,
      switchEnabled,
      cancellationClosesAt,
      selfCancelRefund,
      merchantUserId,
      organizerUserId,
      managerUserIds,
      helperUserIds,
      managerGroupIds,
      helperGroupIds,
      organizerPartyIds,
      speakerPartyIds,
      sponsorPartyIds,
      relatedEventIds,
      seriesId,
      seriesPattern,
      signupNote,
      termsUrl,
      listed,
      featured,
      categoryId: category.id,
      registrationFormId: registrationForm.id,
      accessPasswordHash,
      accessTags,
      hostModule,
      hostKind,
      hostId,
    })
    const created = await findEventById(id)
    if (!created) return { error: 'Event created but could not be reloaded.' }
    await notifyEventPublishedActivity({
      event: created,
      actorUserId: String(input.actorUserId ?? ''),
    })
    return { event: created }
  } catch (error) {
    const missing = tableMissingMessage(error, 'sf_events')
    if (missing) return { error: missing }
    return {
      error: error instanceof Error ? error.message : 'Could not create event.',
    }
  }
}

function shiftIso(raw: unknown, deltaMs: number): string {
  const s = String(raw ?? '').trim()
  if (!s) return ''
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return ''
  return new Date(d.getTime() + deltaMs).toISOString()
}

/**
 * Create a finite series of concrete events from one form payload + pattern.
 * First occurrence is the series root (seriesId = its id, pattern stored there).
 */
export async function createEventSeries(
  input: UpsertEventInput,
  pattern: EventSeriesPattern,
): Promise<
  | { event: EventRecord; createdCount: number; seriesId: string }
  | { error: string }
> {
  const firstStart = parseOptionalDate(input.startsAt)
  if (!firstStart) {
    return { error: 'Set a start time before creating a recurring series.' }
  }
  const starts = expandSeriesStarts(firstStart, pattern)
  if (starts.length < 2) {
    return {
      error:
        'That recurrence only produces one date — widen the end count/date or pick more weekdays.',
    }
  }

  const rootStart = starts[0]!
  const firstEnd = parseOptionalDate(input.endsAt)
  const durationMs =
    firstEnd && firstEnd.getTime() >= firstStart.getTime()
      ? firstEnd.getTime() - firstStart.getTime()
      : 0

  const baseSlug =
    normalizeSlug(input.slug) ||
    normalizeSlug(input.title) ||
    'event'
  const rootId = crypto.randomUUID()
  const rootDelta = rootStart.getTime() - firstStart.getTime()

  const root = await createEvent({
    ...input,
    id: rootId,
    slug: `${baseSlug}-${occurrenceDateSuffix(rootStart)}`.slice(0, 120),
    startsAt: rootStart.toISOString(),
    endsAt:
      durationMs > 0
        ? new Date(rootStart.getTime() + durationMs).toISOString()
        : input.endsAt,
    registrationOpensAt: shiftIso(input.registrationOpensAt, rootDelta),
    registrationClosesAt: shiftIso(input.registrationClosesAt, rootDelta),
    cancellationClosesAt: shiftIso(input.cancellationClosesAt, rootDelta),
    seriesId: rootId,
    seriesPattern: pattern,
  })
  if ('error' in root) return root

  let createdCount = 1
  for (let i = 1; i < starts.length; i += 1) {
    const occStart = starts[i]!
    const deltaMs = occStart.getTime() - firstStart.getTime()
    const copy = await createEvent({
      ...input,
      id: crypto.randomUUID(),
      slug: `${baseSlug}-${occurrenceDateSuffix(occStart)}`.slice(0, 120),
      startsAt: occStart.toISOString(),
      endsAt:
        durationMs > 0
          ? new Date(occStart.getTime() + durationMs).toISOString()
          : '',
      registrationOpensAt: shiftIso(input.registrationOpensAt, deltaMs),
      registrationClosesAt: shiftIso(input.registrationClosesAt, deltaMs),
      cancellationClosesAt: shiftIso(input.cancellationClosesAt, deltaMs),
      seriesId: rootId,
      seriesPattern: null,
      // Each date starts empty — do not inherit related links from the form.
      relatedEventIds: [],
    })
    if ('error' in copy) {
      return {
        error: `Created ${createdCount} of ${starts.length} dates, then failed: ${copy.error}`,
      }
    }
    createdCount += 1
  }

  return { event: root.event, createdCount, seriesId: rootId }
}

/** Events that share a seriesId (concrete dates). */
export async function listEventsInSeries(seriesId: string): Promise<EventRecord[]> {
  const id = seriesId.trim()
  if (!id) return []
  try {
    const rows = await db
      .select()
      .from(sfEvents)
      .where(eq(sfEvents.seriesId, id))
      .orderBy(asc(sfEvents.startsAt), asc(sfEvents.title), asc(sfEvents.id))
    return rows.map(mapEvent)
  } catch {
    return []
  }
}

/** Pattern from the series root (id === seriesId), if stored. */
export async function findSeriesPattern(
  seriesId: string,
): Promise<EventSeriesPattern | null> {
  const id = seriesId.trim()
  if (!id) return null
  const root = await findEventById(id)
  return root?.seriesPattern ?? null
}

async function copyTiersBetweenEvents(sourceId: string, targetId: string): Promise<void> {
  try {
    const { listTicketTiersForEvent, createTicketTier } = await import('./tiers')
    const tiers = await listTicketTiersForEvent(sourceId)
    for (const tier of tiers) {
      await createTicketTier({
        eventId: targetId,
        title: tier.title,
        shortDescription: tier.shortDescription,
        description: tier.description,
        kind: tier.kind,
        capacity: tier.capacity ?? '',
        maxPerBooking: tier.maxPerBooking ?? '',
        price: tier.price ?? '',
        priceModifier:
          tier.priceModifierMode === 'percent'
            ? `${tier.priceModifier}%`
            : tier.priceModifier,
        priceLabel: tier.priceLabel,
        priceRules: tier.priceRules,
        titleColor: tier.titleColor,
        borderColor: tier.borderColor,
        backgroundColor: tier.backgroundColor,
        sortOrder: tier.sortOrder,
        memberPrice: tier.memberPrice ?? '',
        groupPrices: tier.groupPrices,
      })
    }
  } catch {
    /* best-effort — series dates still usable without tiers */
  }
}

/**
 * Turn an existing standalone event into a series root and create the other dates.
 * Saves seriesId = this event’s id and stores the pattern on it.
 */
export async function expandEventIntoSeries(
  eventId: string,
  input: UpsertEventInput,
  pattern: EventSeriesPattern,
): Promise<
  | { event: EventRecord; createdCount: number; seriesId: string }
  | { error: string }
> {
  const id = eventId.trim()
  if (!id) return { error: 'Missing event id.' }
  const current = await findEventById(id)
  if (!current) return { error: 'Event not found.' }
  if (current.seriesId) {
    return { error: 'This event is already part of a series.' }
  }

  const firstStart = parseOptionalDate(input.startsAt) ?? current.startsAt
  if (!firstStart) {
    return { error: 'Set a start time before creating a recurring series.' }
  }
  const starts = expandSeriesStarts(firstStart, pattern)
  if (starts.length < 2) {
    return {
      error:
        'That recurrence only produces one date — widen the end count/date or pick more weekdays.',
    }
  }

  const rootStart = starts[0]!
  const firstEnd = parseOptionalDate(input.endsAt) ?? current.endsAt
  const durationMs =
    firstEnd && firstEnd.getTime() >= firstStart.getTime()
      ? firstEnd.getTime() - firstStart.getTime()
      : 0
  const rootDelta = rootStart.getTime() - firstStart.getTime()
  const baseSlug =
    normalizeSlug(input.slug) ||
    normalizeSlug(current.slug) ||
    normalizeSlug(input.title) ||
    normalizeSlug(current.title) ||
    'event'

  try {
    await db
      .update(sfEvents)
      .set({
        seriesId: id,
        seriesPattern: pattern,
        slug: `${baseSlug}-${occurrenceDateSuffix(rootStart)}`.slice(0, 120),
        startsAt: rootStart,
        endsAt:
          durationMs > 0 ? new Date(rootStart.getTime() + durationMs) : firstEnd,
        registrationOpensAt: (() => {
          const iso = shiftIso(
            input.registrationOpensAt ??
              current.registrationOpensAt?.toISOString() ??
              '',
            rootDelta,
          )
          return iso ? new Date(iso) : null
        })(),
        registrationClosesAt: (() => {
          const iso = shiftIso(
            input.registrationClosesAt ??
              current.registrationClosesAt?.toISOString() ??
              '',
            rootDelta,
          )
          return iso ? new Date(iso) : null
        })(),
        cancellationClosesAt: (() => {
          const iso = shiftIso(
            input.cancellationClosesAt ??
              current.cancellationClosesAt?.toISOString() ??
              '',
            rootDelta,
          )
          return iso ? new Date(iso) : null
        })(),
      })
      .where(eq(sfEvents.id, id))
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Could not attach series.',
    }
  }

  let createdCount = 1
  for (let i = 1; i < starts.length; i += 1) {
    const occStart = starts[i]!
    const deltaMs = occStart.getTime() - firstStart.getTime()
    const copy = await createEvent({
      ...input,
      title: (input.title || current.title).trim().slice(0, 200),
      id: crypto.randomUUID(),
      slug: `${baseSlug}-${occurrenceDateSuffix(occStart)}`.slice(0, 120),
      startsAt: occStart.toISOString(),
      endsAt:
        durationMs > 0
          ? new Date(occStart.getTime() + durationMs).toISOString()
          : '',
      registrationOpensAt: shiftIso(
        input.registrationOpensAt ??
          current.registrationOpensAt?.toISOString() ??
          '',
        deltaMs,
      ),
      registrationClosesAt: shiftIso(
        input.registrationClosesAt ??
          current.registrationClosesAt?.toISOString() ??
          '',
        deltaMs,
      ),
      cancellationClosesAt: shiftIso(
        input.cancellationClosesAt ??
          current.cancellationClosesAt?.toISOString() ??
          '',
        deltaMs,
      ),
      timezone: input.timezone || current.timezone,
      currency: input.currency ?? current.currency,
      price: input.price ?? current.price ?? '',
      priceRules: input.priceRules ?? current.priceRules,
      venueId: input.venueId ?? current.venueId,
      description: input.description ?? current.description,
      coverMediaId: input.coverMediaId ?? current.coverMediaId,
      coverMediaIds: input.coverMediaIds ?? current.coverMediaIds,
      coverDisplayMode: input.coverDisplayMode ?? current.coverDisplayMode,
      galleryMediaIds: input.galleryMediaIds ?? current.galleryMediaIds,
      capacity: input.capacity ?? current.capacity ?? '',
      waitlistEnabled: input.waitlistEnabled ?? (current.waitlistEnabled ? '1' : '0'),
      requireApproval: input.requireApproval ?? (current.requireApproval ? '1' : '0'),
      selfCancelEnabled:
        input.selfCancelEnabled ?? (current.selfCancelEnabled ? '1' : '0'),
      switchEnabled: input.switchEnabled ?? (current.switchEnabled ? '1' : '0'),
      selfCancelRefund: input.selfCancelRefund ?? (current.selfCancelRefund ? '1' : '0'),
      merchantUserId: input.merchantUserId ?? current.merchantUserId,
      organizerUserId: input.organizerUserId ?? current.organizerUserId,
      managerUserIds: input.managerUserIds ?? current.managerUserIds,
      helperUserIds: input.helperUserIds ?? current.helperUserIds,
      managerGroupIds: input.managerGroupIds ?? current.managerGroupIds,
      helperGroupIds: input.helperGroupIds ?? current.helperGroupIds,
      organizerPartyIds: input.organizerPartyIds ?? current.organizerPartyIds,
      speakerPartyIds: input.speakerPartyIds ?? current.speakerPartyIds,
      sponsorPartyIds: input.sponsorPartyIds ?? current.sponsorPartyIds,
      signupNote: input.signupNote ?? current.signupNote,
      termsUrl: input.termsUrl ?? current.termsUrl,
      listed: input.listed ?? current.listed,
      featured: input.featured ?? current.featured,
      categoryId: input.categoryId ?? current.categoryId,
      registrationFormId: input.registrationFormId ?? current.registrationFormId,
      accessTags: input.accessTags ?? current.accessTags,
      seriesId: id,
      seriesPattern: null,
      relatedEventIds: [],
    })
    if ('error' in copy) {
      return {
        error: `Linked this event and created ${createdCount - 1} of ${starts.length - 1} extra dates, then failed: ${copy.error}`,
      }
    }
    await copyTiersBetweenEvents(id, copy.event.id)
    createdCount += 1
  }

  const event = await findEventById(id)
  if (!event) return { error: 'Series created but event could not be reloaded.' }
  return { event, createdCount, seriesId: id }
}

export async function updateEvent(
  input: UpsertEventInput & { id: string },
): Promise<{ event: EventRecord } | { error: string }> {
  const id = input.id.trim()
  if (!id) return { error: 'Missing event id.' }
  const current = await findEventById(id)
  if (!current) return { error: 'Event not found.' }

  const title = input.title.trim().slice(0, 200) || current.title
  const status: EventStatus = isEventStatus(input.status) ? input.status : current.status
  const timezone =
    (input.timezone ?? current.timezone).trim().slice(0, 80) || current.timezone
  const currency =
    input.currency !== undefined ? parseEventCurrency(input.currency) : current.currency
  const price = input.price !== undefined ? parseOptionalMajor(input.price) : current.price
  const priceRules =
    input.priceRules !== undefined ? input.priceRules : current.priceRules
  const venueId =
    input.venueId !== undefined
      ? input.venueId.trim() || null
      : current.venueId || null
  const description =
    input.description !== undefined
      ? sanitizeRichHtml(input.description).slice(0, 50_000)
      : current.description
  const coverResolved =
    input.coverMediaIds !== undefined ||
    input.coverMediaId !== undefined ||
    input.coverDisplayMode !== undefined
      ? resolveCoverFields({
          coverMediaId:
            input.coverMediaId !== undefined
              ? input.coverMediaId
              : current.coverMediaId,
          coverMediaIds:
            input.coverMediaIds !== undefined
              ? input.coverMediaIds
              : current.coverMediaIds,
          coverDisplayMode:
            input.coverDisplayMode !== undefined
              ? input.coverDisplayMode
              : current.coverDisplayMode,
        })
      : {
          coverMediaId: current.coverMediaId || null,
          coverMediaIds: current.coverMediaIds,
          coverDisplayMode: current.coverDisplayMode,
        }
  const { coverMediaId, coverMediaIds, coverDisplayMode } = coverResolved
  const galleryMediaIds =
    input.galleryMediaIds !== undefined
      ? normalizeGalleryIds(input.galleryMediaIds)
      : current.galleryMediaIds
  const capacity =
    input.capacity !== undefined
      ? parseOptionalCapacity(input.capacity)
      : current.capacity
  const waitlistEnabled =
    input.waitlistEnabled !== undefined
      ? parseListedFlag(input.waitlistEnabled, current.waitlistEnabled)
      : current.waitlistEnabled
  const requireApproval =
    input.requireApproval !== undefined
      ? parseListedFlag(input.requireApproval, current.requireApproval)
      : current.requireApproval
  const startsAt =
    input.startsAt !== undefined ? parseOptionalDate(input.startsAt) : current.startsAt
  const endsAt =
    input.endsAt !== undefined ? parseOptionalDate(input.endsAt) : current.endsAt
  const registrationOpensAt =
    input.registrationOpensAt !== undefined
      ? parseOptionalDate(input.registrationOpensAt)
      : current.registrationOpensAt
  const registrationClosesAt =
    input.registrationClosesAt !== undefined
      ? parseOptionalDate(input.registrationClosesAt)
      : current.registrationClosesAt
  const selfCancelEnabled =
    input.selfCancelEnabled !== undefined
      ? parseListedFlag(input.selfCancelEnabled, current.selfCancelEnabled)
      : current.selfCancelEnabled
  const switchEnabled =
    input.switchEnabled !== undefined
      ? parseListedFlag(input.switchEnabled, current.switchEnabled)
      : current.switchEnabled
  const cancellationClosesAt =
    input.cancellationClosesAt !== undefined
      ? parseOptionalDate(input.cancellationClosesAt)
      : current.cancellationClosesAt
  const selfCancelRefund =
    input.selfCancelRefund !== undefined
      ? parseListedFlag(input.selfCancelRefund, current.selfCancelRefund)
      : current.selfCancelRefund
  const merchantUserId =
    input.merchantUserId !== undefined
      ? String(input.merchantUserId ?? '').trim() || null
      : current.merchantUserId || null
  const organizerUserId =
    input.organizerUserId !== undefined
      ? String(input.organizerUserId ?? '').trim()
      : current.organizerUserId
  const managerUserIds =
    input.managerUserIds !== undefined
      ? parseOptionalIdList(input.managerUserIds)
      : current.managerUserIds
  const helperUserIds =
    input.helperUserIds !== undefined
      ? parseOptionalIdList(input.helperUserIds)
      : current.helperUserIds
  const managerGroupIds =
    input.managerGroupIds !== undefined
      ? parseOptionalIdList(input.managerGroupIds)
      : current.managerGroupIds
  const helperGroupIds =
    input.helperGroupIds !== undefined
      ? parseOptionalIdList(input.helperGroupIds)
      : current.helperGroupIds
  const organizerPartyIds =
    input.organizerPartyIds !== undefined
      ? parseOptionalIdList(input.organizerPartyIds)
      : current.organizerPartyIds
  const speakerPartyIds =
    input.speakerPartyIds !== undefined
      ? parseOptionalIdList(input.speakerPartyIds)
      : current.speakerPartyIds
  const sponsorPartyIds =
    input.sponsorPartyIds !== undefined
      ? parseOptionalIdList(input.sponsorPartyIds)
      : current.sponsorPartyIds
  const relatedEventIds = (
    input.relatedEventIds !== undefined
      ? parseOptionalIdList(input.relatedEventIds)
      : current.relatedEventIds
  ).filter((rid) => rid !== id)
  const signupNote =
    input.signupNote !== undefined
      ? String(input.signupNote ?? '').trim().slice(0, 4000)
      : current.signupNote
  const termsUrl =
    input.termsUrl !== undefined
      ? String(input.termsUrl ?? '').trim().slice(0, 2000)
      : current.termsUrl
  const listed =
    input.listed !== undefined ? parseListedFlag(input.listed, current.listed) : current.listed
  const featured =
    input.featured !== undefined
      ? parseListedFlag(input.featured, current.featured)
      : current.featured
  const category =
    input.categoryId !== undefined
      ? await resolveCategoryId(input.categoryId)
      : { id: current.categoryId || null }
  if ('error' in category) return category
  const registrationForm = await assertRegistrationFormId(
    input.registrationFormId !== undefined
      ? input.registrationFormId
      : current.registrationFormId,
  )
  if ('error' in registrationForm) return registrationForm
  const clearPassword =
    input.clearAccessPassword === true ||
    input.clearAccessPassword === '1' ||
    input.clearAccessPassword === 'on' ||
    input.clearAccessPassword === 'true'
  const plainPassword = String(input.accessPassword ?? '').trim()
  let accessPasswordHash: string | null | undefined
  if (clearPassword) {
    accessPasswordHash = null
  } else if (plainPassword.length > 0) {
    accessPasswordHash = hashEventPassword(plainPassword)
  } else {
    accessPasswordHash = undefined
  }
  const slug =
    input.slug !== undefined ? normalizeSlug(input.slug) : current.slug || null
  const accessTags =
    input.accessTags !== undefined
      ? normalizeAccessTagsForDb(input.accessTags)
      : normalizeAccessTagsForDb(current.accessTags)
  let hostModule = current.hostModule
  let hostKind = current.hostKind
  let hostId = current.hostId
  if (
    input.hostModule !== undefined ||
    input.hostKind !== undefined ||
    input.hostId !== undefined
  ) {
    const hostParsed = parseEventHost({
      hostModule:
        input.hostModule !== undefined ? input.hostModule : current.hostModule,
      hostKind: input.hostKind !== undefined ? input.hostKind : current.hostKind,
      hostId: input.hostId !== undefined ? input.hostId : current.hostId,
    })
    if (!hostParsed.ok) return { error: hostParsed.error }
    hostModule = hostParsed.host?.hostModule ?? ''
    hostKind = hostParsed.host?.hostKind ?? ''
    hostId = hostParsed.host?.hostId ?? ''
  }

  if (startsAt && endsAt && endsAt.getTime() < startsAt.getTime()) {
    return { error: 'End time must be on or after start time.' }
  }
  if (
    registrationOpensAt &&
    registrationClosesAt &&
    registrationClosesAt.getTime() < registrationOpensAt.getTime()
  ) {
    return { error: 'Registration close must be on or after open.' }
  }
  if (venueId) {
    const venue = await findVenueById(venueId)
    if (!venue) return { error: 'Selected venue was not found.' }
  }

  try {
    await db
      .update(sfEvents)
      .set({
        title,
        slug,
        status,
        startsAt,
        endsAt,
        timezone,
        currency,
        price,
        priceRules,
        venueId,
        description,
        coverMediaId,
        coverMediaIds,
        coverDisplayMode,
        galleryMediaIds,
        capacity,
        waitlistEnabled,
        requireApproval,
        registrationOpensAt,
        registrationClosesAt,
        selfCancelEnabled,
        switchEnabled,
        cancellationClosesAt,
        selfCancelRefund,
        merchantUserId,
        organizerUserId,
        managerUserIds,
        helperUserIds,
        managerGroupIds,
        helperGroupIds,
        organizerPartyIds,
        speakerPartyIds,
        sponsorPartyIds,
        relatedEventIds,
        signupNote,
        termsUrl,
        listed,
        featured,
        categoryId: category.id,
        registrationFormId: registrationForm.id,
        ...(accessPasswordHash !== undefined ? { accessPasswordHash } : {}),
        accessTags,
        hostModule,
        hostKind,
        hostId,
      })
      .where(eq(sfEvents.id, id))
    const updated = await findEventById(id)
    if (!updated) return { error: 'Event updated but could not be reloaded.' }
    await notifyEventPublishedActivity({
      event: updated,
      actorUserId: String(input.actorUserId ?? ''),
    })
    return { event: updated }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Could not update event.',
    }
  }
}

/** True when the viewer is listed as manager/helper (ignores app-admin bypass). */
export function viewerIsAssignedToEvent(
  event: Pick<
    EventRecord,
    | 'managerUserIds'
    | 'helperUserIds'
    | 'managerGroupIds'
    | 'helperGroupIds'
  >,
  viewer: AccessViewer,
): boolean {
  const uid = (viewer.userId || '').trim()
  if (uid) {
    if (event.managerUserIds.includes(uid) || event.helperUserIds.includes(uid)) {
      return true
    }
  }
  const groups = viewer.groupIds || []
  if (groups.length === 0) return false
  return (
    event.managerGroupIds.some((g) => groups.includes(g)) ||
    event.helperGroupIds.some((g) => groups.includes(g))
  )
}

/**
 * Sync assignment helper kept for “Managed by me” list filtering.
 * Write gates use `viewerMayEditEvent` (staff → organizer → standing team).
 */
export function viewerCanManageEvent(
  event: Pick<
    EventRecord,
    | 'managerUserIds'
    | 'helperUserIds'
    | 'managerGroupIds'
    | 'helperGroupIds'
  >,
  viewer: AccessViewer,
): boolean {
  if (viewer.isAppAdmin) return true
  return viewerIsAssignedToEvent(event, viewer)
}

/**
 * Store write: create when the viewer is staff or holds `events.manage`.
 * Does not require `admin.events`. A standing-team manager creates nothing.
 */
export async function createEventForViewer(
  viewer: AccessViewer,
  input: UpsertEventInput,
): Promise<{ event: EventRecord } | { error: string }> {
  if (!(await viewerMayCreateEvent(viewer))) {
    return { error: 'You cannot create events.' }
  }
  const uid = (viewer.userId || '').trim()
  const requested = String(input.organizerUserId ?? '').trim()
  const isStaff = await viewerIsEventsStaff(viewer)
  const organizerUserId = requested || (!isStaff && uid ? uid : '')
  return createEvent({
    ...input,
    organizerUserId,
    actorUserId: input.actorUserId ?? uid,
  })
}

/** Same create gate as `createEventForViewer`, then the admin finite series expand. */
export async function createEventSeriesForViewer(
  viewer: AccessViewer,
  input: UpsertEventInput,
  pattern: EventSeriesPattern,
): Promise<
  | { event: EventRecord; createdCount: number; seriesId: string }
  | { error: string }
> {
  if (!(await viewerMayCreateEvent(viewer))) {
    return { error: 'You cannot create events.' }
  }
  const uid = (viewer.userId || '').trim()
  const requested = String(input.organizerUserId ?? '').trim()
  const isStaff = await viewerIsEventsStaff(viewer)
  const organizerUserId = requested || (!isStaff && uid ? uid : '')
  return createEventSeries(
    {
      ...input,
      organizerUserId,
      actorUserId: input.actorUserId ?? uid,
    },
    pattern,
  )
}

/** Store write: update when `viewerMayEditEvent` allows. No `admin.events` required. */
export async function updateEventForViewer(
  viewer: AccessViewer,
  input: UpsertEventInput & { id: string },
): Promise<{ event: EventRecord } | { error: string }> {
  const current = await findEventById(input.id)
  if (!current) return { error: 'Event not found.' }
  if (!(await viewerMayEditEvent(current, viewer))) {
    return { error: 'You cannot edit this event.' }
  }
  const isStaff = await viewerIsEventsStaff(viewer)
  return updateEvent({
    ...input,
    organizerUserId: isStaff ? input.organizerUserId : undefined,
    actorUserId: input.actorUserId ?? viewer.userId ?? '',
  })
}

/** Events the viewer may edit on the public manage desk. */
export async function listEventsViewerMayManage(
  viewer: AccessViewer,
): Promise<EventRecord[]> {
  const events = await listEvents()
  if (await viewerIsEventsStaff(viewer)) return events
  const uid = (viewer.userId || '').trim()
  if (!uid) return []
  const managedOrganizers = new Set(await listOrganizerIdsManagedBy(uid))
  return events.filter((event) => {
    const owner = (event.organizerUserId || '').trim()
    if (owner && owner === uid) return true
    if (owner && managedOrganizers.has(owner)) return true
    return false
  })
}

export async function viewerOrganizesAnyEvent(
  viewer: AccessViewer,
): Promise<boolean> {
  const uid = (viewer.userId || '').trim()
  if (!uid) return false
  try {
    const [row] = await db
      .select({ id: sfEvents.id })
      .from(sfEvents)
      .where(eq(sfEvents.organizerUserId, uid))
      .limit(1)
    return Boolean(row?.id)
  } catch {
    return false
  }
}

export async function addStandingManager(input: {
  organizerUserId: string
  managerUserId: string
}): Promise<{ ok: true } | { error: string }> {
  const organizerUserId = input.organizerUserId.trim()
  const managerUserId = input.managerUserId.trim()
  if (!organizerUserId) return { error: 'Missing organizer.' }
  if (!managerUserId) return { error: 'Choose a manager.' }
  if (managerUserId === organizerUserId) {
    return { error: 'The organizer already owns these events.' }
  }
  try {
    await db
      .insert(sfEventOrganizerManagers)
      .values({ organizerUserId, managerUserId })
      .onConflictDoNothing()
    return { ok: true }
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : 'Could not assign that manager.',
    }
  }
}

export async function removeStandingManager(input: {
  organizerUserId: string
  managerUserId: string
}): Promise<{ ok: true } | { error: string }> {
  const organizerUserId = input.organizerUserId.trim()
  const managerUserId = input.managerUserId.trim()
  if (!organizerUserId || !managerUserId) return { error: 'Missing manager.' }
  try {
    await db
      .delete(sfEventOrganizerManagers)
      .where(
        and(
          eq(sfEventOrganizerManagers.organizerUserId, organizerUserId),
          eq(sfEventOrganizerManagers.managerUserId, managerUserId),
        ),
      )
    return { ok: true }
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : 'Could not remove that manager.',
    }
  }
}

export { listStandingManagerIds }

/** Store write: delete when `viewerMayEditEvent` allows. No `admin.events` required. */
export async function deleteEventForViewer(
  viewer: AccessViewer,
  id: string,
): Promise<{ ok: true } | { error: string }> {
  const current = await findEventById(id)
  if (!current) return { error: 'Event not found.' }
  if (!(await viewerMayEditEvent(current, viewer))) {
    return { error: 'You cannot delete this event.' }
  }
  return deleteEvent(id)
}

/** Duplicate an event as a new draft (optional tier copy). */
export async function duplicateEvent(
  sourceId: string,
  options?: { copyTiers?: boolean },
): Promise<{ event: EventRecord } | { error: string }> {
  const source = await findEventById(sourceId)
  if (!source) return { error: 'Event not found.' }

  const baseSlug = source.slug
    ? `${source.slug}-copy`.slice(0, 120)
    : normalizeSlug(`${source.title}-copy`)

  const created = await createEvent({
    title: `${source.title} (copy)`.slice(0, 200),
    slug: baseSlug || undefined,
    status: 'draft',
    startsAt: source.startsAt?.toISOString() ?? '',
    endsAt: source.endsAt?.toISOString() ?? '',
    timezone: source.timezone,
    currency: source.currency,
    price: source.price ?? '',
    priceRules: source.priceRules,
    venueId: source.venueId,
    description: source.description,
    coverMediaId: source.coverMediaId,
    coverMediaIds: source.coverMediaIds,
    coverDisplayMode: source.coverDisplayMode,
    galleryMediaIds: source.galleryMediaIds,
    capacity: source.capacity ?? '',
    waitlistEnabled: source.waitlistEnabled ? '1' : '0',
    requireApproval: source.requireApproval ? '1' : '0',
    registrationOpensAt: source.registrationOpensAt?.toISOString() ?? '',
    registrationClosesAt: source.registrationClosesAt?.toISOString() ?? '',
    selfCancelEnabled: source.selfCancelEnabled ? '1' : '0',
    switchEnabled: source.switchEnabled ? '1' : '0',
    cancellationClosesAt: source.cancellationClosesAt?.toISOString() ?? '',
    selfCancelRefund: source.selfCancelRefund ? '1' : '0',
    merchantUserId: source.merchantUserId,
    organizerUserId: source.organizerUserId,
    managerUserIds: source.managerUserIds,
    helperUserIds: source.helperUserIds,
    managerGroupIds: source.managerGroupIds,
    helperGroupIds: source.helperGroupIds,
    organizerPartyIds: source.organizerPartyIds,
    speakerPartyIds: source.speakerPartyIds,
    sponsorPartyIds: source.sponsorPartyIds,
    relatedEventIds: source.relatedEventIds,
    signupNote: source.signupNote,
    termsUrl: source.termsUrl,
    listed: source.listed,
    featured: source.featured,
    categoryId: source.categoryId,
    registrationFormId: source.registrationFormId,
    accessTags: source.accessTags,
  })
  if ('error' in created) return created

  // Copy password gate without re-prompting (hash clone).
  if (source.hasAccessPassword) {
    const hash = await getEventAccessPasswordHash(source.id)
    if (hash) {
      try {
        await db
          .update(sfEvents)
          .set({ accessPasswordHash: hash })
          .where(eq(sfEvents.id, created.event.id))
      } catch {
        /* best-effort */
      }
    }
  }

  if (options?.copyTiers !== false) {
    try {
      const { listTicketTiersForEvent, createTicketTier } = await import('./tiers')
      const tiers = await listTicketTiersForEvent(source.id)
      for (const tier of tiers) {
        await createTicketTier({
          eventId: created.event.id,
          title: tier.title,
          shortDescription: tier.shortDescription,
          description: tier.description,
          kind: tier.kind,
          capacity: tier.capacity ?? '',
          maxPerBooking: tier.maxPerBooking ?? '',
          price: tier.price ?? '',
          priceModifier:
            tier.priceModifierMode === 'percent'
              ? `${tier.priceModifier}%`
              : tier.priceModifier,
          priceLabel: tier.priceLabel,
          priceRules: tier.priceRules,
          titleColor: tier.titleColor,
          borderColor: tier.borderColor,
          backgroundColor: tier.backgroundColor,
          sortOrder: tier.sortOrder,
        })
      }
    } catch {
      // Tier copy is best-effort.
    }
  }

  return created
}

export async function deleteEvent(
  id: string,
): Promise<{ ok: true } | { error: string }> {
  const trimmed = id.trim()
  if (!trimmed) return { error: 'Missing event id.' }
  try {
    await db.delete(sfEvents).where(eq(sfEvents.id, trimmed))
    return { ok: true }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Could not delete event.',
    }
  }
}

/** Published events for public list / particles (ACL applied by caller). */
export async function listPublishedEvents(options?: {
  includePast?: boolean
  /** When true (default), omit unlisted events from discovery. */
  listedOnly?: boolean
  /** When true, only events marked Featured (carousel particle). */
  featuredOnly?: boolean
  /** Limit to one editorial category. Does not replace the featured flag. */
  categoryId?: string
  /** Limit to several categories (e.g. parent + sub-categories). */
  categoryIds?: string[]
  limit?: number
  now?: Date
}): Promise<EventRecord[]> {
  const now = options?.now ?? new Date()
  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 200)
  const listedOnly = options?.listedOnly !== false
  const featuredOnly = options?.featuredOnly === true
  try {
    const published = eq(sfEvents.status, 'published')
    const upcoming = or(isNull(sfEvents.startsAt), gte(sfEvents.startsAt, now))
    const listed = eq(sfEvents.listed, true)
    const featured = eq(sfEvents.featured, true)
    const categoryId = (options?.categoryId || '').trim()
    const categoryIds = (options?.categoryIds ?? [])
      .map((id) => id.trim())
      .filter(Boolean)
    let base = listedOnly ? and(published, listed) : published
    if (featuredOnly) base = and(base, featured)
    if (categoryIds.length > 0) {
      base = and(base, inArray(sfEvents.categoryId, categoryIds))
    } else if (categoryId) {
      base = and(base, eq(sfEvents.categoryId, categoryId))
    }
    const rows = await db
      .select()
      .from(sfEvents)
      .where(options?.includePast ? base : and(base, upcoming))
      .orderBy(asc(sfEvents.startsAt), asc(sfEvents.title), asc(sfEvents.id))
      .limit(limit)
    return rows.map(mapEvent)
  } catch {
    return []
  }
}

/** Resolve a public event by slug or id (published only). */
export async function findPublishedEventByPublicKey(
  key: string,
): Promise<EventRecord | null> {
  const trimmed = key.trim()
  if (!trimmed) return null
  try {
    const [bySlug] = await db
      .select()
      .from(sfEvents)
      .where(and(eq(sfEvents.status, 'published'), eq(sfEvents.slug, trimmed)))
      .limit(1)
    if (bySlug) return mapEvent(bySlug)
    const [byId] = await db
      .select()
      .from(sfEvents)
      .where(and(eq(sfEvents.status, 'published'), eq(sfEvents.id, trimmed)))
      .limit(1)
    return byId ? mapEvent(byId) : null
  } catch {
    return null
  }
}

/** Drop events the viewer cannot see (multi-tag OR). */
export function filterEventsForViewer(
  events: EventRecord[],
  viewer: AccessViewer,
): EventRecord[] {
  return events.filter((event) => canSeeNavAccessTags(event.accessTags, viewer))
}

/** Published upcoming counts for the Dashboard card. */
export async function countUpcomingEvents(now = new Date()): Promise<{
  upcoming: number
  thisWeek: number
}> {
  const weekEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
  const [upcomingRow] = await db
    .select({ n: count() })
    .from(sfEvents)
    .where(
      and(
        eq(sfEvents.status, 'published'),
        gte(sfEvents.startsAt, now),
      ),
    )
  const [weekRow] = await db
    .select({ n: count() })
    .from(sfEvents)
    .where(
      and(
        eq(sfEvents.status, 'published'),
        gte(sfEvents.startsAt, now),
        lt(sfEvents.startsAt, weekEnd),
      ),
    )
  return {
    upcoming: Number(upcomingRow?.n) || 0,
    thisWeek: Number(weekRow?.n) || 0,
  }
}
