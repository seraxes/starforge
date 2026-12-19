'use server'

import { revalidatePath } from '@/core/content/defer-revalidate'

import { recordCurrentAdminActivity } from '@/core/audit'
import {
  getAccessViewer,
  getAdminAccessViewer,
  requireAdminArea,
} from '@/core/acl/access'
import type { AclGrantLevel } from '@/core/acl/levels'
import { normalizeLocaleTextMap, type LocaleTextMap } from '@/core/i18n/locale-text'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { priceRulesFromForm } from './price-rules'
import { parseSeriesPatternFromForm } from './series'
import { saveEventsModuleSettings } from './settings'
import {
  createEventCategory,
  deleteEventCategory,
  updateEventCategory,
} from './categories'
import {
  createEvent,
  createVenue,
  deleteEvent,
  deleteVenue,
  createEventSeries,
  duplicateEvent,
  expandEventIntoSeries,
  findEventById,
  updateEvent,
  updateVenue,
} from './store'
import {
  viewerIsEventsStaff,
  viewerMayCreateEvent,
  viewerMayEditEvent,
} from './edit-access-server'
import { draftEventDescription } from './ai-draft'
import type {
  EventDescriptionDraftInput,
  EventDescriptionDraftResult,
} from './ai-draft-rules'
import {
  checkEventsAiDraftRateLimit,
  EVENTS_AI_DRAFT_RATE_LIMITED_MESSAGE,
} from './rate-limit'
import type { EventsAdminActionState } from './types'

export type { EventsAdminActionState }

async function requireEventsModuleOn(): Promise<EventsAdminActionState | null> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.events)) {
    return {
      error: 'Events is disabled. Enable it under Settings → Modules.',
    }
  }
  return null
}

/**
 * Admin Events writes — app admin or Users → ACL `admin.events` grant.
 * Subscription `events.manage` still opens /admin in this slice; writes are
 * scoped by `viewerMayEditEvent`. Staff Edit stays `/admin/events`.
 */
async function requireEventsAdmin(
  min: AclGrantLevel = 'edit',
): Promise<EventsAdminActionState | null> {
  const session = await requireAdminArea('admin.events', min)
  if (!session) {
    return {
      error:
        'Sign in with Events admin access (app admin or ACL → Events) to manage Events.',
    }
  }
  return requireEventsModuleOn()
}

/** True when the viewer is Events staff (app admin or ACL `admin.events` edit). */
async function viewerHasEventsAclGrant(): Promise<boolean> {
  const viewer = await getAdminAccessViewer()
  return viewerIsEventsStaff(viewer)
}

/** Global Events settings, venues, categories, and parties. Manage level. */
async function requireEventsStaffAdmin(): Promise<EventsAdminActionState | null> {
  const denied = await requireEventsAdmin('manage')
  if (denied) return denied
  if (await viewerHasEventsAclGrant()) return null
  return {
    error: 'Organizer subscriptions can manage assigned events only — not global Events settings.',
  }
}

/**
 * Per-event admin write gate. Admin actions keep `requireEventsAdmin`.
 * Decide order after that: staff → organizerUserId → standing team → deny.
 */
async function requireEventEditor(
  eventId: string,
  min: AclGrantLevel = 'edit',
): Promise<EventsAdminActionState | null> {
  const id = eventId.trim()
  if (!id) return { error: 'Missing event id.' }
  const denied = await requireEventsAdmin(min)
  if (denied) return denied

  const event = await findEventById(id)
  if (!event) return { error: 'Event not found.' }
  const viewer = await getAdminAccessViewer()
  if (await viewerMayEditEvent(event, viewer)) return null
  return {
    error: 'You can only manage events you organize or are assigned to manage.',
  }
}

function revalidateEventsAdmin(eventId?: string) {
  revalidatePath('/admin/events')
  revalidatePath('/admin/events/venues')
  revalidatePath('/admin/events/settings')
  revalidatePath('/admin/events/tiers')
  revalidatePath('/admin/events/registrants')
  revalidatePath('/admin/events/check-in')
  revalidatePath('/admin/events/parties')
  revalidatePath('/admin/events/categories')
  revalidatePath('/admin')
  revalidatePath('/events')
  if (eventId) {
    revalidatePath(`/admin/events/${eventId}`)
  }
}

function parseIdListJson(formData: FormData, key: string): string {
  return String(formData.get(key) ?? '[]')
}

function eventFieldsFromForm(formData: FormData) {
  return {
    title: String(formData.get('title') ?? ''),
    slug: String(formData.get('slug') ?? ''),
    status: String(formData.get('status') ?? 'draft'),
    startsAt: datetimeLocalToIso(String(formData.get('startsAt') ?? '')),
    endsAt: datetimeLocalToIso(String(formData.get('endsAt') ?? '')),
    timezone: String(formData.get('timezone') ?? 'UTC'),
    currency: String(formData.get('currency') ?? ''),
    price: String(formData.get('price') ?? ''),
    priceRules: priceRulesFromForm(formData),
    venueId: String(formData.get('venueId') ?? ''),
    description: String(formData.get('description') ?? ''),
    coverMediaId: String(formData.get('coverMediaId') ?? ''),
    coverMediaIds: String(formData.get('coverMediaIdsJson') ?? '[]'),
    coverDisplayMode: String(formData.get('coverDisplayMode') ?? 'static'),
    galleryMediaIds: String(formData.get('galleryMediaIdsJson') ?? '[]'),
    capacity: String(formData.get('capacity') ?? ''),
    waitlistEnabled: formData.get('waitlistEnabled') === '1' ? '1' : '0',
    requireApproval: formData.get('requireApproval') === '1' ? '1' : '0',
    registrationOpensAt: datetimeLocalToIso(
      String(formData.get('registrationOpensAt') ?? ''),
    ),
    registrationClosesAt: datetimeLocalToIso(
      String(formData.get('registrationClosesAt') ?? ''),
    ),
    selfCancelEnabled: formData.get('selfCancelEnabled') === '1' ? '1' : '0',
    switchEnabled: formData.get('switchEnabled') === '1' ? '1' : '0',
    cancellationClosesAt: datetimeLocalToIso(
      String(formData.get('cancellationClosesAt') ?? ''),
    ),
    selfCancelRefund: formData.get('selfCancelRefund') === '1' ? '1' : '0',
    merchantUserId: String(formData.get('merchantUserId') ?? '').trim(),
    managerUserIds: parseIdListJson(formData, 'managerUserIdsJson'),
    helperUserIds: parseIdListJson(formData, 'helperUserIdsJson'),
    managerGroupIds: parseIdListJson(formData, 'managerGroupIdsJson'),
    helperGroupIds: parseIdListJson(formData, 'helperGroupIdsJson'),
    organizerPartyIds: parseIdListJson(formData, 'organizerPartyIdsJson'),
    speakerPartyIds: parseIdListJson(formData, 'speakerPartyIdsJson'),
    sponsorPartyIds: parseIdListJson(formData, 'sponsorPartyIdsJson'),
    relatedEventIds: parseIdListJson(formData, 'relatedEventIdsJson'),
    signupNote: String(formData.get('signupNote') ?? ''),
    termsUrl: String(formData.get('termsUrl') ?? ''),
    listed: formData.get('listed') === '0' ? '0' : '1',
    featured: formData.get('featured') === '1' ? '1' : '0',
    categoryId: String(formData.get('categoryId') ?? ''),
    registrationFormId: String(formData.get('registrationFormId') ?? ''),
    accessPassword: String(formData.get('accessPassword') ?? ''),
    clearAccessPassword: formData.get('clearAccessPassword') === '1' ? '1' : '',
    accessTags: parseAccessTagsFromForm(formData),
    hostModule: String(formData.get('hostModule') ?? ''),
    hostKind: String(formData.get('hostKind') ?? ''),
    hostId: String(formData.get('hostId') ?? ''),
  }
}

function parseLocaleMap(formData: FormData, key: string): LocaleTextMap {
  const raw = String(formData.get(key) ?? '').trim()
  if (!raw) return {}
  try {
    return normalizeLocaleTextMap(JSON.parse(raw) as unknown)
  } catch {
    return {}
  }
}

function parseAccessTagsFromForm(formData: FormData): unknown {
  const raw = String(formData.get('accessTagsJson') ?? '').trim()
  if (!raw) return ['public']
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return raw.split(/[,|]/).map((s) => s.trim()).filter(Boolean)
  }
}

function datetimeLocalToIso(raw: string): string {
  const s = raw.trim()
  if (!s) return ''
  // `<input type="datetime-local">` → treat as local wall time → ISO
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

/* ─── Venues ─────────────────────────────────────────────────────────────── */

export async function createVenueAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsStaffAdmin()
  if (denied) return denied

  const result = await createVenue({
    name: String(formData.get('name') ?? ''),
    kind: String(formData.get('kind') ?? 'venue'),
    ownerUserId: String(formData.get('ownerUserId') ?? ''),
    address: String(formData.get('address') ?? ''),
    description: String(formData.get('description') ?? ''),
    latitude: String(formData.get('latitude') ?? ''),
    longitude: String(formData.get('longitude') ?? ''),
    coverMediaId: String(formData.get('coverMediaId') ?? ''),
    galleryMediaIds: String(formData.get('galleryMediaIdsJson') ?? '[]'),
    accessTags: parseAccessTagsFromForm(formData),
  })
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  return {
    ok: true,
    message: `Venue “${result.venue.name}” created.`,
    id: result.venue.id,
  }
}

export async function updateVenueAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsStaffAdmin()
  if (denied) return denied

  const id = String(formData.get('id') ?? '').trim()
  const result = await updateVenue({
    id,
    name: String(formData.get('name') ?? ''),
    kind: String(formData.get('kind') ?? 'venue'),
    ownerUserId: String(formData.get('ownerUserId') ?? ''),
    address: String(formData.get('address') ?? ''),
    description: String(formData.get('description') ?? ''),
    latitude: String(formData.get('latitude') ?? ''),
    longitude: String(formData.get('longitude') ?? ''),
    coverMediaId: String(formData.get('coverMediaId') ?? ''),
    galleryMediaIds: String(formData.get('galleryMediaIdsJson') ?? '[]'),
    accessTags: parseAccessTagsFromForm(formData),
  })
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  return {
    ok: true,
    message: `Venue “${result.venue.name}” saved.`,
    id: result.venue.id,
  }
}

export async function deleteVenueAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsStaffAdmin()
  if (denied) return denied
  const id = String(formData.get('id') ?? '').trim()
  const result = await deleteVenue(id)
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  return { ok: true, message: 'Venue deleted.', id }
}

/** Geocode venue address via MapProvider (Nominatim for leaflet-osm). */
export async function geocodeVenueAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsStaffAdmin()
  if (denied) return denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing venue id.' }

  const { findVenueById } = await import('./store')
  const venue = await findVenueById(id)
  if (!venue) return { error: 'Venue not found.' }

  const query = (venue.address || venue.name || '').trim()
  if (!query) return { error: 'Add an address (or name) before geocoding.' }

  try {
    const { getMapProvider } = await import('@/core/maps')
    const provider = await getMapProvider()
    if (!provider.geocode) {
      return { error: 'Active map provider does not support geocoding.' }
    }
    const point = await provider.geocode(query)
    if (!point) return { error: 'No geocode result for that address.' }

    const updated = await updateVenue({
      id,
      name: venue.name,
      address: venue.address,
      description: venue.description,
      latitude: String(point.lat),
      longitude: String(point.lng),
      coverMediaId: venue.coverMediaId,
      galleryMediaIds: venue.galleryMediaIds,
      accessTags: venue.accessTags,
    })
    if ('error' in updated) return { error: updated.error }
    revalidateEventsAdmin()
    return {
      ok: true,
      message: `Geocoded “${venue.name}” → ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}.`,
      id,
    }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Geocode failed.',
    }
  }
}

/* ─── Events ─────────────────────────────────────────────────────────────── */

function parseAfterIntent(formData: FormData): 'apply' | 'save' {
  const raw = String(formData.get('after') ?? 'save').trim().toLowerCase()
  return raw === 'apply' ? 'apply' : 'save'
}

export async function createEventAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsAdmin()
  if (denied) return denied

  const viewer = await getAdminAccessViewer()
  if (!(await viewerMayCreateEvent(viewer))) {
    return { error: 'You cannot create events.' }
  }

  const after = parseAfterIntent(formData)
  const fields = eventFieldsFromForm(formData)
  const staff = await viewerHasEventsAclGrant()
  const uid = (viewer.userId || '').trim()
  // Organizer create owns the row. Staff create may leave organizerUserId empty.
  const organizerUserId = staff ? '' : uid
  // Keep managerUserIds for staff lists / notify; owner lives on organizerUserId.
  if (!staff && uid) {
    const managers = (() => {
      try {
        const parsed = JSON.parse(String(fields.managerUserIds || '[]'))
        return Array.isArray(parsed)
          ? parsed.map((v) => String(v).trim()).filter(Boolean)
          : []
      } catch {
        return [] as string[]
      }
    })()
    if (!managers.includes(uid)) managers.push(uid)
    fields.managerUserIds = JSON.stringify(managers)
    if (!(fields.merchantUserId || '').trim()) {
      fields.merchantUserId = uid
    }
  }
  const recurringOn = String(formData.get('recurringEnabled') ?? '') === '1'
  const seriesPattern = parseSeriesPatternFromForm(formData)
  if (recurringOn && !seriesPattern) {
    return {
      error:
        'Recurring is on but the pattern is incomplete — set an end count or until date.',
    }
  }
  const publisher = await getAccessViewer()
  const actorUserId = (publisher.userId || '').trim()
  const result = seriesPattern
    ? await createEventSeries({ ...fields, actorUserId, organizerUserId }, seriesPattern)
    : await createEvent({ ...fields, actorUserId, organizerUserId })
  if ('error' in result) return { error: result.error }
  await recordCurrentAdminActivity('event.create', { type: 'event', id: result.event.id })
  revalidateEventsAdmin(result.event.id)
  const createdCount =
    'createdCount' in result && typeof result.createdCount === 'number'
      ? result.createdCount
      : 1
  return {
    ok: true,
    message:
      createdCount > 1
        ? `Created series “${result.event.title}” — ${createdCount} dates.`
        : `Event “${result.event.title}” created.`,
    id: result.event.id,
    after,
  }
}

export async function updateEventAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const id = String(formData.get('id') ?? '').trim()
  const denied = await requireEventEditor(id)
  if (denied) return denied

  const after = parseAfterIntent(formData)
  const fields = eventFieldsFromForm(formData)
  const publisher = await getAccessViewer()
  const actorUserId = (publisher.userId || '').trim()
  const result = await updateEvent({
    id,
    ...fields,
    actorUserId,
  })
  if ('error' in result) return { error: result.error }
  await recordCurrentAdminActivity('event.update', { type: 'event', id: result.event.id })

  const recurringOn = String(formData.get('recurringEnabled') ?? '') === '1'
  const seriesPattern = parseSeriesPatternFromForm(formData)
  if (recurringOn) {
    if (!seriesPattern) {
      return {
        error:
          'Recurring is on but the pattern is incomplete — set an end count or until date.',
      }
    }
    if (result.event.seriesId) {
      revalidateEventsAdmin(result.event.id)
      return {
        ok: true,
        message: `Event “${result.event.title}” saved. Already in a series — recurrence fields were ignored.`,
        id: result.event.id,
        after,
      }
    }
    const expanded = await expandEventIntoSeries(
      id,
      { ...fields, actorUserId },
      seriesPattern,
    )
    if ('error' in expanded) return { error: expanded.error }
    revalidateEventsAdmin(expanded.event.id)
    return {
      ok: true,
      message: `Saved and created series — ${expanded.createdCount} dates.`,
      id: expanded.event.id,
      after,
    }
  }

  revalidateEventsAdmin(result.event.id)
  return {
    ok: true,
    message: `Event “${result.event.title}” saved.`,
    id: result.event.id,
    after,
  }
}

export async function deleteEventAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const id = String(formData.get('id') ?? '').trim()
  const denied = await requireEventEditor(id, 'manage')
  if (denied) return denied
  const result = await deleteEvent(id)
  if ('error' in result) return { error: result.error }
  await recordCurrentAdminActivity('event.delete', { type: 'event', id })
  revalidateEventsAdmin()
  return { ok: true, message: 'Event deleted.', id }
}

export async function duplicateEventAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const id = String(formData.get('id') ?? '').trim()
  const denied = await requireEventEditor(id)
  if (denied) return denied
  const copyTiers = formData.get('copyTiers') !== '0'
  const result = await duplicateEvent(id, { copyTiers })
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin(result.event.id)
  return {
    ok: true,
    message: `Duplicated as “${result.event.title}”.`,
    id: result.event.id,
  }
}

export type EventUnlockActionState = {
  error?: string
  ok?: boolean
}

/**
 * Public: unlock a password-gated published event (sets httpOnly cookie).
 */
export async function unlockEventPasswordAction(
  _prev: EventUnlockActionState,
  formData: FormData,
): Promise<EventUnlockActionState> {
  const moduleOff = await requireEventsModuleOn()
  if (moduleOff) return { error: moduleOff.error }

  const eventId = String(formData.get('eventId') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  if (!eventId) return { error: 'Missing event.' }
  if (!password.trim()) return { error: 'Enter the event password.' }

  const { findEventById, getEventAccessPasswordHash } = await import('./store')
  const { verifyEventPassword, setEventPasswordUnlockCookie } = await import(
    './access-password'
  )

  const event = await findEventById(eventId)
  if (!event || event.status !== 'published') {
    return { error: 'Event not found.' }
  }
  const hash = await getEventAccessPasswordHash(eventId)
  if (!hash) {
    return { error: 'This event is not password protected.' }
  }
  if (!verifyEventPassword(password, hash)) {
    return { error: 'Incorrect password.' }
  }

  const set = await setEventPasswordUnlockCookie(eventId)
  if (!set.ok) return { error: set.error }

  const pathKey = event.slug || event.id
  revalidatePath('/events')
  revalidatePath(`/events/${encodeURIComponent(pathKey)}`)
  return { ok: true }
}

/* ─── Parties ────────────────────────────────────────────────────────────── */

export async function createEventPartyAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsStaffAdmin()
  if (denied) return denied

  const { createEventParty } = await import('./parties')
  const result = await createEventParty({
    name: String(formData.get('name') ?? ''),
    kind: String(formData.get('kind') ?? 'organizer'),
    url: String(formData.get('url') ?? ''),
    blurb: String(formData.get('blurb') ?? ''),
    avatarMediaId: String(formData.get('coverMediaId') ?? formData.get('avatarMediaId') ?? ''),
  })
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  return {
    ok: true,
    message: `Party “${result.party.name}” created.`,
    id: result.party.id,
  }
}

export async function updateEventPartyAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsStaffAdmin()
  if (denied) return denied

  const { updateEventParty } = await import('./parties')
  const id = String(formData.get('id') ?? '').trim()
  const result = await updateEventParty({
    id,
    name: String(formData.get('name') ?? ''),
    kind: String(formData.get('kind') ?? 'organizer'),
    url: String(formData.get('url') ?? ''),
    blurb: String(formData.get('blurb') ?? ''),
    avatarMediaId: String(formData.get('coverMediaId') ?? formData.get('avatarMediaId') ?? ''),
  })
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  return {
    ok: true,
    message: `Party “${result.party.name}” saved.`,
    id: result.party.id,
  }
}

export async function deleteEventPartyAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsStaffAdmin()
  if (denied) return denied

  const { deleteEventParty } = await import('./parties')
  const id = String(formData.get('id') ?? '').trim()
  const result = await deleteEventParty(id)
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  return { ok: true, message: 'Party deleted.', id }
}

/* ─── Settings ───────────────────────────────────────────────────────────── */

export async function saveEventsSettingsAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsStaffAdmin()
  if (denied) return denied

  try {
    const { ensureEventRegistrationFormSeeded } = await import('./registration-form')
    await ensureEventRegistrationFormSeeded()
    const settings = await saveEventsModuleSettings({
      defaultTimezone: String(formData.get('defaultTimezone') ?? 'UTC'),
      preventDuplicate: formData.get('preventDuplicate') === '1',
      tierCapacityDisplay: String(
        formData.get('tierCapacityDisplay') ?? 'both',
      ) as import('./types').TierCapacityDisplayMode,
      aiDraftEnabled: formData.get('aiDraftEnabled') === '1',
    })
    revalidateEventsAdmin()
    return {
      ok: true,
      message: `Events settings saved (default timezone ${settings.defaultTimezone}).`,
    }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Could not save Events settings.',
    }
  }
}

/**
 * Seed Email Manager templates + rules for Events triggers (idempotent fixed ids).
 */
export async function seedEventsEmailStartersAction(
  _prev: EventsAdminActionState,
  _formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsStaffAdmin()
  if (denied) return denied

  try {
    const { seedEmailStarter } = await import('@/modules/email-manager/api.server')
    const {
      EVENTS_REGISTERED_TRIGGER,
      EVENTS_WAITLIST_PROMOTED_TRIGGER,
      EVENTS_ORGANIZER_NOTIFY_TRIGGER,
      EVENTS_ATTENDEE_REMINDER_TRIGGER,
      EVENTS_REGISTRANT_CANCELLED_TRIGGER,
    } = await import('./triggers')

    async function upsertStarter(input: {
      tplId: string
      ruleId: string
      tplLabel: string
      ruleLabel: string
      triggerKey: string
      subject: string
      bodyText: string
      audience?: { toFromPayload: string[] }
    }) {
      const audience = input.audience ?? { toFromPayload: ['respondentEmail'] }
      await seedEmailStarter({
        template: {
          id: input.tplId,
          label: input.tplLabel,
          moduleCategory: 'events',
          subject: input.subject,
          bodyText: input.bodyText,
        },
        rule: {
          id: input.ruleId,
          label: input.ruleLabel,
          moduleCategory: 'events',
          enabled: true,
          triggerKey: input.triggerKey,
          mode: 'automatic',
          conditions: { all: [] },
          audience,
          templateId: input.tplId,
        },
      })
    }

    await upsertStarter({
      tplId: 'tpl-events-registered-default',
      ruleId: 'rule-events-registered-default',
      tplLabel: 'Events — registration confirm',
      ruleLabel: 'Events — confirm registrant',
      triggerKey: EVENTS_REGISTERED_TRIGGER,
      subject: 'Registration: {{eventTitle}}',
      bodyText:
        'Hi {{name}},\n\nYour registration for {{eventTitle}} is {{registrationStatus}}.\nTicket: {{ticketTierTitle}}\nGuests: {{guests}}\n\nShow your door ticket (QR): {{ticketUrl}}\n\n— Starforge Events',
    })

    await upsertStarter({
      tplId: 'tpl-events-waitlist-promoted-default',
      ruleId: 'rule-events-waitlist-promoted-default',
      tplLabel: 'Events — waitlist promoted',
      ruleLabel: 'Events — waitlist promoted',
      triggerKey: EVENTS_WAITLIST_PROMOTED_TRIGGER,
      subject: 'A seat opened: {{eventTitle}}',
      bodyText:
        'Hi {{name}},\n\nA seat opened for {{eventTitle}} and you are now registered.\nTicket: {{ticketTierTitle}}\nGuests: {{guests}}\n\nShow your door ticket (QR): {{ticketUrl}}\n\n— Starforge Events',
    })

    await upsertStarter({
      tplId: 'tpl-events-organizer-notify-default',
      ruleId: 'rule-events-organizer-notify-default',
      tplLabel: 'Events — organizer notify',
      ruleLabel: 'Events — notify organizers',
      triggerKey: EVENTS_ORGANIZER_NOTIFY_TRIGGER,
      audience: { toFromPayload: ['organizerEmails'] },
      subject: 'New registration: {{eventTitle}}',
      bodyText:
        'New registration for {{eventTitle}}.\n\nName: {{name}}\nEmail: {{email}}\nStatus: {{registrationStatus}}\nTicket: {{ticketTierTitle}}\nGuests: {{guests}}\n\n— Starforge Events',
    })

    await upsertStarter({
      tplId: 'tpl-events-attendee-reminder-default',
      ruleId: 'rule-events-attendee-reminder-default',
      tplLabel: 'Events — attendee reminder',
      ruleLabel: 'Events — remind attendee',
      triggerKey: EVENTS_ATTENDEE_REMINDER_TRIGGER,
      subject: 'Reminder: {{eventTitle}}',
      bodyText:
        'Hi {{name}},\n\nThis is a reminder that {{eventTitle}} starts soon ({{eventStartsAt}}).\nTicket: {{ticketTierTitle}}\nGuests: {{guests}}\n\nShow your door ticket (QR): {{ticketUrl}}\n\n— Starforge Events',
    })

    await upsertStarter({
      tplId: 'tpl-events-registrant-cancelled-default',
      ruleId: 'rule-events-registrant-cancelled-default',
      tplLabel: 'Events — registrant cancelled',
      ruleLabel: 'Events — registrant cancelled',
      triggerKey: EVENTS_REGISTRANT_CANCELLED_TRIGGER,
      subject: 'Registration cancelled: {{eventTitle}}',
      bodyText:
        'Hi {{name}},\n\nYour registration for {{eventTitle}} has been cancelled.\nTicket: {{ticketTierTitle}}\n\n— Starforge Events',
    })

    const { ensureEventRegistrationFormSeeded } = await import('./registration-form')
    await ensureEventRegistrationFormSeeded()

    revalidateEventsAdmin()
    revalidatePath('/admin/email')
    return {
      ok: true,
      message:
        'Seeded Events email starters (registered, waitlist-promoted, organizer-notify, attendee-reminder, registrant-cancelled) and ensured the event-registration Form definition.',
    }
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : 'Could not seed Events email starters.',
    }
  }
}

/* ─── Ticket tiers ───────────────────────────────────────────────────────── */

export async function createTicketTierAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const eventId = String(formData.get('eventId') ?? '')
  const denied = await requireEventEditor(eventId)
  if (denied) return denied

  const { createTicketTier } = await import('./tiers')
  const result = await createTicketTier({
    eventId,
    title: String(formData.get('title') ?? ''),
    shortDescription: String(formData.get('shortDescription') ?? ''),
    description: String(formData.get('description') ?? ''),
    kind: String(formData.get('kind') ?? 'general'),
    capacity: String(formData.get('capacity') ?? ''),
    maxPerBooking: String(formData.get('maxPerBooking') ?? ''),
    price: String(formData.get('price') ?? ''),
    memberPrice: String(formData.get('memberPrice') ?? ''),
    groupPrices: String(formData.get('groupPrices') ?? ''),
    priceModifier: String(formData.get('priceModifier') ?? ''),
    priceLabel: String(formData.get('priceLabel') ?? ''),
    titleColor: String(formData.get('titleColor') ?? ''),
    borderColor: String(formData.get('borderColor') ?? ''),
    backgroundColor: String(formData.get('backgroundColor') ?? ''),
    sortOrder: String(formData.get('sortOrder') ?? '0'),
  })
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  revalidatePath('/events')
  return {
    ok: true,
    message: `Tier “${result.tier.title}” created.`,
    id: result.tier.id,
  }
}

export async function updateTicketTierAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const eventId = String(formData.get('eventId') ?? '')
  const denied = await requireEventEditor(eventId)
  if (denied) return denied

  const { updateTicketTier } = await import('./tiers')
  const id = String(formData.get('id') ?? '').trim()
  const result = await updateTicketTier({
    id,
    eventId,
    title: String(formData.get('title') ?? ''),
    shortDescription: String(formData.get('shortDescription') ?? ''),
    description: String(formData.get('description') ?? ''),
    kind: String(formData.get('kind') ?? 'general'),
    capacity: String(formData.get('capacity') ?? ''),
    maxPerBooking: String(formData.get('maxPerBooking') ?? ''),
    price: String(formData.get('price') ?? ''),
    memberPrice: String(formData.get('memberPrice') ?? ''),
    groupPrices: String(formData.get('groupPrices') ?? ''),
    priceModifier: String(formData.get('priceModifier') ?? ''),
    priceLabel: String(formData.get('priceLabel') ?? ''),
    titleColor: String(formData.get('titleColor') ?? ''),
    borderColor: String(formData.get('borderColor') ?? ''),
    backgroundColor: String(formData.get('backgroundColor') ?? ''),
    sortOrder: String(formData.get('sortOrder') ?? '0'),
  })
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  revalidatePath('/events')
  return {
    ok: true,
    message: `Tier “${result.tier.title}” saved.`,
    id: result.tier.id,
  }
}

export async function deleteTicketTierAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const id = String(formData.get('id') ?? '').trim()
  const { findTicketTierById, deleteTicketTier } = await import('./tiers')
  const tier = id ? await findTicketTierById(id) : null
  const denied = await requireEventEditor(tier?.eventId || '', 'manage')
  if (denied) return denied

  const result = await deleteTicketTier(id)
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  return { ok: true, message: 'Tier deleted.', id }
}

export async function reorderTicketTiersAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const eventId = String(formData.get('eventId') ?? '').trim()
  const denied = await requireEventEditor(eventId)
  if (denied) return denied

  const orderedIds = String(formData.get('orderedIds') ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)

  const { reorderTicketTiers } = await import('./tiers')
  const result = await reorderTicketTiers(eventId, orderedIds)
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  revalidatePath('/events')
  return { ok: true, message: 'Ticket type order saved.' }
}

/* ─── Registrants ────────────────────────────────────────────────────────── */

export async function updateRegistrationStatusAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const { findRegistrationById, updateRegistrationStatus } = await import(
    './registrations'
  )
  const { isAdminRegistrationStatus } = await import('./registration-status')
  const id = String(formData.get('id') ?? '').trim()
  const existing = id ? await findRegistrationById(id) : null
  const denied = await requireEventEditor(existing?.eventId || '')
  if (denied) return denied
  const status = String(formData.get('status') ?? '').trim()
  if (!isAdminRegistrationStatus(status)) {
    return { error: 'Invalid status.' }
  }
  const result = await updateRegistrationStatus(id, status)
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  return {
    ok: true,
    message: `Registration for ${result.registration.email} → ${result.registration.status}.`,
    id: result.registration.id,
  }
}

export async function createRegistrationAdminAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const eventId = String(formData.get('eventId') ?? '')
  const denied = await requireEventEditor(eventId)
  if (denied) return denied

  const { createEventRegistration } = await import('./registrations')
  const { isAdminRegistrationStatus } = await import('./registration-status')
  const statusRaw = String(formData.get('status') ?? 'registered').trim()
  const status = isAdminRegistrationStatus(statusRaw) ? statusRaw : 'registered'
  const guests = Number(String(formData.get('guests') ?? '1'))
  const result = await createEventRegistration({
    eventId,
    ticketTierId: String(formData.get('ticketTierId') ?? ''),
    userId: String(formData.get('userId') ?? ''),
    name: String(formData.get('name') ?? ''),
    email: String(formData.get('email') ?? ''),
    guests: Number.isFinite(guests) ? guests : 1,
    attendance: String(formData.get('attendance') ?? 'in_person'),
    notes: String(formData.get('notes') ?? ''),
    admin: true,
    status,
  })
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin(result.registration.eventId)
  return {
    ok: true,
    message: `Registrant “${result.registration.name}” added.`,
    id: result.registration.id,
  }
}

export async function updateRegistrationAdminAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const { findRegistrationById, updateEventRegistration } = await import(
    './registrations'
  )
  const { isAdminRegistrationStatus } = await import('./registration-status')
  const id = String(formData.get('id') ?? '').trim()
  const existing = id ? await findRegistrationById(id) : null
  const denied = await requireEventEditor(existing?.eventId || '')
  if (denied) return denied
  const statusRaw = String(formData.get('status') ?? 'registered').trim()
  const status = isAdminRegistrationStatus(statusRaw) ? statusRaw : 'registered'
  const guests = Number(String(formData.get('guests') ?? '1'))
  const result = await updateEventRegistration({
    id,
    name: String(formData.get('name') ?? ''),
    email: String(formData.get('email') ?? ''),
    guests: Number.isFinite(guests) ? guests : 1,
    attendance: String(formData.get('attendance') ?? 'in_person'),
    notes: String(formData.get('notes') ?? ''),
    ticketTierId: String(formData.get('ticketTierId') ?? ''),
    userId: String(formData.get('userId') ?? ''),
    status,
  })
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin(result.registration.eventId)
  return {
    ok: true,
    message: `Registrant “${result.registration.name}” saved.`,
    id: result.registration.id,
  }
}

export async function deleteRegistrationAdminAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const { findRegistrationById, deleteEventRegistration } = await import(
    './registrations'
  )
  const id = String(formData.get('id') ?? '').trim()
  const existing = id ? await findRegistrationById(id) : null
  const denied = await requireEventEditor(existing?.eventId || '', 'manage')
  if (denied) return denied
  const result = await deleteEventRegistration(id)
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  return { ok: true, message: 'Registrant deleted.', id }
}

/**
 * Queue a paced Email Manager broadcast to registered seats for one event.
 * Uses enqueueEmailBroadcast only — never getMailer().
 */
export async function emailEventRegistrantsAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const eventId = String(formData.get('eventId') ?? '').trim()
  const templateId = String(formData.get('templateId') ?? '').trim()
  if (!eventId) return { error: 'Select an event first.' }
  if (!templateId) return { error: 'Select an email template.' }

  const denied = await requireEventEditor(eventId, 'manage')
  if (denied) return denied

  const event = await findEventById(eventId)
  if (!event) return { error: 'Event not found.' }

  const { listRegistrationsForEvent } = await import('./registrations')
  const rows = await listRegistrationsForEvent(eventId, { includeCancelled: true })
  const registered = rows.filter((r) => r.status === 'registered' && r.email.includes('@'))
  if (!registered.length) {
    return { error: 'No registered attendees with email addresses for this event.' }
  }

  const { buildEventsRegistrationEmailPayload } = await import('./email-emit')
  const { findTicketTierById } = await import('./tiers')
  const tierTitleCache = new Map<string, string>()
  const recipients: Array<{ email: string; payload: Record<string, unknown> }> = []
  for (const reg of registered) {
    let tierTitle = ''
    const tierId = (reg.ticketTierId || '').trim()
    if (tierId) {
      if (tierTitleCache.has(tierId)) {
        tierTitle = tierTitleCache.get(tierId) || ''
      } else {
        try {
          const tier = await findTicketTierById(tierId)
          tierTitle = tier?.title || ''
        } catch {
          tierTitle = ''
        }
        tierTitleCache.set(tierId, tierTitle)
      }
    }
    const payload = await buildEventsRegistrationEmailPayload({
      event,
      registration: reg,
      ticketTierTitle: tierTitle,
    })
    recipients.push({
      email: reg.email,
      payload: { ...payload },
    })
  }

  const { enqueueEmailBroadcast, isEmailManagerEnabled } = await import(
    '@/modules/email-manager/api.server'
  )
  if (!(await isEmailManagerEnabled())) {
    return {
      error: 'Email Manager is disabled. Enable it under Settings → Modules.',
    }
  }

  const result = await enqueueEmailBroadcast({
    label: `Event registrants — ${event.title}`,
    templateId,
    moduleCategory: 'events',
    sourceKey: `events:${eventId}`,
    recipients,
  })

  if (!result.ok) {
    return { error: result.error || 'Could not queue registrant email.' }
  }

  revalidateEventsAdmin(eventId)
  revalidatePath('/admin/email/broadcasts')
  return {
    ok: true,
    message: result.message || 'Registrant email queued.',
    id: result.broadcastId,
  }
}

export async function checkInRegistrationAdminAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const { findRegistrationById, checkInRegistration } = await import('./registrations')
  const id = String(formData.get('id') ?? '').trim()
  const existing = id ? await findRegistrationById(id) : null
  const denied = await requireEventEditor(existing?.eventId || '')
  if (denied) return denied
  const result = await checkInRegistration(id)
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin(result.registration.eventId)
  revalidatePath('/admin/events/check-in')
  return {
    ok: true,
    message: `Checked in “${result.registration.name}”.`,
    id: result.registration.id,
  }
}

export async function clearCheckInRegistrationAdminAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const { findRegistrationById, clearRegistrationCheckIn } = await import(
    './registrations'
  )
  const id = String(formData.get('id') ?? '').trim()
  const existing = id ? await findRegistrationById(id) : null
  const denied = await requireEventEditor(existing?.eventId || '')
  if (denied) return denied
  const result = await clearRegistrationCheckIn(id)
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin(result.registration.eventId)
  revalidatePath('/admin/events/check-in')
  return {
    ok: true,
    message: `Cleared check-in for “${result.registration.name}”.`,
    id: result.registration.id,
  }
}

/* ─── Public one-click register (area cards) ─────────────────────────────── */

export type QuickRegisterActionResult = {
  ok?: boolean
  needsAuth?: boolean
  needsForm?: boolean
  reason?: string
  message?: string
  error?: string
  status?: string
  /** Same-origin checkout path when a paid tier needs payment. */
  redirectUrl?: string
}

export async function quickRegisterAction(
  eventId: string,
  tierId: string,
  couponCode?: string | null,
): Promise<QuickRegisterActionResult> {
  const { quickRegisterForTier } = await import('./quick-register')
  const result = await quickRegisterForTier(eventId, tierId, couponCode)
  if ('needsAuth' in result) return { needsAuth: true }
  if ('needsForm' in result) return { needsForm: true, reason: result.reason }
  if ('error' in result) return { error: result.error }
  revalidatePath('/events')
  revalidatePath(`/events`)
  if (result.ok) {
    revalidateEventsAdmin(eventId)
  }
  return {
    ok: true,
    status: result.status,
    message: result.message,
    ...(result.redirectUrl ? { redirectUrl: result.redirectUrl } : {}),
  }
}

export type CancelOwnRegistrationActionResult =
  | {
      ok: true
      message: string
      refundMessage?: string
    }
  | { needsAuth: true }
  | { error: string }

export async function cancelOwnRegistrationAction(
  registrationId: string,
  options?: { requestRefund?: boolean },
): Promise<CancelOwnRegistrationActionResult> {
  const { getAppSession } = await import('@/core/auth/session')
  const session = await getAppSession()
  const userId = (session?.user?.id || '').trim()
  if (!userId) return { needsAuth: true }

  const off = await requireEventsModuleOn()
  if (off) return { error: off.error || 'Events is disabled.' }

  const { cancelOwnRegistration } = await import('./registrations')
  const result = await cancelOwnRegistration(userId, registrationId, {
    requestRefund: options?.requestRefund === true,
  })
  if ('error' in result) return { error: result.error }

  revalidatePath('/events')
  revalidatePath('/account/events')
  revalidateEventsAdmin(result.registration.eventId)

  const message = 'Registration cancelled.'
  let refundMessage: string | undefined
  if (result.refund) {
    if (result.refund.ok) {
      refundMessage = result.refund.message || 'Refund requested.'
    } else if (result.refund.code === 'refunds_not_implemented') {
      refundMessage =
        'Your seat was cancelled. Refund processing is not available yet — the organizer may refund manually.'
    } else {
      refundMessage =
        result.refund.message ||
        'Your seat was cancelled. A refund could not be requested.'
    }
  }
  return { ok: true, message, ...(refundMessage ? { refundMessage } : {}) }
}

export type SwitchOwnRegistrationActionResult =
  | { ok: true; message: string }
  | { needsAuth: true }
  | { error: string }

export async function switchOwnRegistrationTierAction(
  registrationId: string,
  targetTierId: string,
): Promise<SwitchOwnRegistrationActionResult> {
  const { getAppSession } = await import('@/core/auth/session')
  const session = await getAppSession()
  const userId = (session?.user?.id || '').trim()
  if (!userId) return { needsAuth: true }

  const off = await requireEventsModuleOn()
  if (off) return { error: off.error || 'Events is disabled.' }

  const { switchOwnRegistrationTier } = await import('./registrations')
  const result = await switchOwnRegistrationTier(
    userId,
    registrationId,
    targetTierId,
  )
  if ('error' in result) return { error: result.error }

  revalidatePath('/events')
  revalidatePath('/account/events')
  revalidateEventsAdmin(result.registration.eventId)
  return { ok: true, message: 'Switched ticket type.' }
}

function categoryFieldsFromForm(formData: FormData) {
  return {
    title: String(formData.get('title') ?? ''),
    slug: String(formData.get('slug') ?? ''),
    description: String(formData.get('description') ?? ''),
    registrationFormId: String(formData.get('registrationFormId') ?? ''),
    parentId: String(formData.get('parentId') ?? ''),
    published: formData.get('published') === '0' ? '0' : '1',
    sortOrder: String(formData.get('sortOrder') ?? '0'),
    accessTags: parseAccessTagsFromForm(formData),
    titleLocales: parseLocaleMap(formData, 'titleLocales'),
    descriptionLocales: parseLocaleMap(formData, 'descriptionLocales'),
  }
}

export async function createEventCategoryAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsStaffAdmin()
  if (denied) return denied
  const result = await createEventCategory(categoryFieldsFromForm(formData))
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  return {
    ok: true,
    message: `Category “${result.category.title}” created.`,
    id: result.category.id,
  }
}

export async function updateEventCategoryAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsStaffAdmin()
  if (denied) return denied
  const id = String(formData.get('id') ?? '').trim()
  const result = await updateEventCategory({
    id,
    ...categoryFieldsFromForm(formData),
  })
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  return {
    ok: true,
    message: `Category “${result.category.title}” saved.`,
    id: result.category.id,
  }
}

export async function deleteEventCategoryAction(
  _prev: EventsAdminActionState,
  formData: FormData,
): Promise<EventsAdminActionState> {
  const denied = await requireEventsStaffAdmin()
  if (denied) return denied
  const id = String(formData.get('id') ?? '').trim()
  const result = await deleteEventCategory(id)
  if ('error' in result) return { error: result.error }
  revalidateEventsAdmin()
  return { ok: true, message: 'Category deleted.', id }
}

/**
 * Admin Draft description. Lands in the editor only — never writes or publishes.
 */
export async function draftAdminEventDescriptionAction(
  input: EventDescriptionDraftInput,
): Promise<EventDescriptionDraftResult> {
  const eventId = (input.eventId || '').trim()
  if (eventId) {
    const denied = await requireEventEditor(eventId)
    if (denied) return { error: denied.error }
  } else {
    const denied = await requireEventsAdmin()
    if (denied) return { error: denied.error }
    const viewer = await getAdminAccessViewer()
    if (!(await viewerMayCreateEvent(viewer))) {
      return { error: 'You cannot create events.' }
    }
  }

  const viewer = await getAdminAccessViewer()
  const userId = (viewer.userId || '').trim()
  if (!userId) return { error: 'Sign in to draft a description.' }
  const limited = await checkEventsAiDraftRateLimit(userId)
  if (!limited.ok) return { error: EVENTS_AI_DRAFT_RATE_LIMITED_MESSAGE }

  return draftEventDescription({ ...input, eventId: eventId || undefined })
}
