'use server'

import { headers } from 'next/headers'

import { getAccessViewer } from '@/core/acl/access'
import { revalidatePath } from '@/core/content/defer-revalidate'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { memberOwnsMedia } from '@/modules/media/api.server'
import { hasCollectCapability } from '@/modules/payments/api'
import { getPersonaByHandle, searchPublicPersonas } from '@/modules/profiles/api.server'

import { draftEventDescription } from './ai-draft'
import type {
  EventDescriptionDraftInput,
  EventDescriptionDraftResult,
} from './ai-draft-rules'
import { categoryAllowsViewer, listEventCategories } from './categories'
import {
  viewerIsEventsStaff,
  viewerMayAssignStandingManagers,
  viewerMayCreateEvent,
  viewerMayCreateMembershipBook,
  viewerMayCreateOrganizerPlace,
  viewerMayEditEvent,
  viewerMayEditMembershipBook,
  viewerMayManageVenue,
} from './edit-access-server'
import { membershipLevelFromForm, membershipRuleFromForm } from './membership-books'
import {
  createMembershipBook,
  createMembershipLevel,
  createMembershipRule,
  deleteMembershipBook,
  deleteMembershipLevel,
  deleteMembershipRule,
  findMembershipBookById,
  findMembershipLevelById,
  findMembershipRuleById,
  updateMembershipBook,
} from './membership-books-store'
import {
  decidePublicCoverBind,
  decidePublicGalleryBind,
  decidePublicPaymentsSection,
  publicBasicFieldsFromForm,
  publicEventWriteInput,
  publicOpenSectionsFromForm,
  publicSaveStatus,
  publicSectionIsOpen,
  validatePublicBasicFields,
} from './public-manage'
import {
  decidePublicRegistrationOnEvent,
  isPublicRegistrantStatus,
  type PublicRegistrantSearchHit,
} from './public-registrants'
import {
  loadMemberRegistrationContact,
  resolvePublicRegistrantMember,
  searchPublicEventRegistrants,
} from './public-registrants-server'
import {
  checkEventsAiDraftRateLimit,
  checkEventsWriteRateLimit,
  EVENTS_AI_DRAFT_RATE_LIMITED_MESSAGE,
  EVENTS_WRITE_RATE_LIMITED_MESSAGE,
} from './rate-limit'
import {
  checkInRegistration,
  createEventRegistration,
  findLatestRegistrationForUserOnEvent,
  findRegistrationById,
  updateEventRegistration,
  updateRegistrationStatus,
} from './registrations'
import { parseSeriesPatternFromForm } from './series'
import {
  addStandingManager,
  createEventForViewer,
  createEventSeriesForViewer,
  createVenue,
  deleteVenue,
  expandEventIntoSeries,
  findEventById,
  findVenueById,
  listEventPickerVenues,
  removeStandingManager,
  updateEventForViewer,
  updateVenue,
} from './store'
import {
  organizerPlaceCreateInput,
  parseOrganizerPlaceKind,
} from './venue-access'
import {
  createTicketTier,
  deleteTicketTier,
  findTicketTierById,
  updateTicketTier,
} from './tiers'
import type { EventsAdminActionState } from './types'

export type EventsPublicActionState = EventsAdminActionState

async function requireEventsModuleOn(): Promise<EventsPublicActionState | null> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.events)) {
    return { error: 'Events is disabled.' }
  }
  return null
}

function revalidatePublicEvents(eventId?: string) {
  revalidatePath('/account/events')
  revalidatePath('/account/events/manage')
  revalidatePath('/account/events/new')
  revalidatePath('/account/events/manage/team')
  revalidatePath('/account/events/venues')
  revalidatePath('/account/events/venues/new')
  revalidatePath('/account/events/books')
  revalidatePath('/events')
  if (eventId) {
    revalidatePath(`/account/events/manage/${eventId}`)
    revalidatePath(`/events/${eventId}`)
  }
}

function revalidatePublicVenues(venueId?: string) {
  revalidatePublicEvents()
  if (venueId) {
    revalidatePath(`/account/events/venues/${venueId}`)
  }
}

async function publishedCategoryIdsForViewer(): Promise<string[]> {
  const viewer = await getAccessViewer()
  const categories = await listEventCategories()
  return categories
    .filter((category) => categoryAllowsViewer(category.id, category, viewer))
    .map((category) => category.id)
}

async function allowedVenueIdsForViewer(
  organizerUserId: string,
  currentVenueId?: string,
): Promise<string[]> {
  const viewer = await getAccessViewer()
  const venues = await listEventPickerVenues(viewer, organizerUserId)
  const ids = venues.map((venue) => venue.id)
  const current = (currentVenueId || '').trim()
  if (current && !ids.includes(current)) ids.push(current)
  return ids
}

async function assertCoverBind(input: {
  nextCoverMediaId: string
  currentCoverMediaId: string
  libraryOwnerUserId: string
}): Promise<EventsPublicActionState | null> {
  const viewer = await getAccessViewer()
  const isStaff = await viewerIsEventsStaff(viewer)
  const next = input.nextCoverMediaId.trim()
  const owner = input.libraryOwnerUserId.trim()
  const owns = next && owner ? await memberOwnsMedia(owner, next) : false
  if (
    decidePublicCoverBind({
      isStaff,
      nextCoverMediaId: next,
      currentCoverMediaId: input.currentCoverMediaId,
      memberOwnsNext: owns,
    })
  ) {
    return null
  }
  return { error: 'Choose a cover from the organizer library.' }
}

async function assertGalleryBind(input: {
  nextGalleryMediaIds: string[]
  currentGalleryMediaIds: string[]
  libraryOwnerUserId: string
}): Promise<EventsPublicActionState | null> {
  const viewer = await getAccessViewer()
  const isStaff = await viewerIsEventsStaff(viewer)
  const owner = input.libraryOwnerUserId.trim()
  const owned: string[] = []
  if (!isStaff && owner) {
    for (const id of input.nextGalleryMediaIds) {
      if (input.currentGalleryMediaIds.includes(id)) continue
      if (await memberOwnsMedia(owner, id)) owned.push(id)
    }
  }
  if (
    decidePublicGalleryBind({
      isStaff,
      nextGalleryMediaIds: input.nextGalleryMediaIds,
      currentGalleryMediaIds: input.currentGalleryMediaIds,
      ownedMediaIds: owned,
    })
  ) {
    return null
  }
  return { error: 'Choose gallery images from your own uploads.' }
}

async function paymentsAllowedForViewer(input: {
  viewer: Awaited<ReturnType<typeof getAccessViewer>>
  organizerUserId: string
}): Promise<boolean> {
  const isStaff = await viewerIsEventsStaff(input.viewer)
  const organizerUserId = input.organizerUserId.trim() || (input.viewer.userId || '').trim()
  const organizerHasCollect = organizerUserId
    ? await hasCollectCapability(organizerUserId)
    : false
  return decidePublicPaymentsSection({ isStaff, organizerHasCollect })
}

function recurringFromForm(
  formData: FormData,
  openSections: ReturnType<typeof publicOpenSectionsFromForm>,
): { pattern: ReturnType<typeof parseSeriesPatternFromForm>; error?: string } {
  if (!publicSectionIsOpen(openSections, 'recurring')) return { pattern: null }
  const recurringOn = String(formData.get('recurringEnabled') ?? '') === '1'
  const pattern = parseSeriesPatternFromForm(formData)
  if (recurringOn && !pattern) {
    return {
      pattern: null,
      error:
        'Recurring is on but the pattern is incomplete — set an end count or until date.',
    }
  }
  return { pattern }
}

type PublicWriterGate =
  | { ok: true; viewer: Awaited<ReturnType<typeof getAccessViewer>> }
  | { ok: false; state: EventsPublicActionState }

async function requirePublicWriter(): Promise<PublicWriterGate> {
  const moduleOff = await requireEventsModuleOn()
  if (moduleOff) return { ok: false, state: moduleOff }
  const viewer = await getAccessViewer()
  const userId = (viewer.userId || '').trim()
  if (!userId || !viewer.isRegistered) {
    return { ok: false, state: { error: 'Sign in to manage events.' } }
  }
  const limited = await checkEventsWriteRateLimit(userId, await headers())
  if (!limited.ok) {
    return { ok: false, state: { error: EVENTS_WRITE_RATE_LIMITED_MESSAGE } }
  }
  return { ok: true, viewer }
}

export async function createPublicEventAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  if (!(await viewerMayCreateEvent(viewer))) {
    return { error: 'You cannot create events.' }
  }

  const parsed = publicBasicFieldsFromForm(formData)
  const validated = validatePublicBasicFields({
    fields: parsed,
    publishedCategoryIds: await publishedCategoryIdsForViewer(),
    allowedVenueIds: await allowedVenueIdsForViewer((viewer.userId || '').trim()),
  })
  if ('error' in validated) return { error: validated.error }

  const coverDenied = await assertCoverBind({
    nextCoverMediaId: validated.fields.coverMediaId,
    currentCoverMediaId: '',
    libraryOwnerUserId: (viewer.userId || '').trim(),
  })
  if (coverDenied) return coverDenied

  const openSections = publicOpenSectionsFromForm(formData)
  const isStaff = await viewerIsEventsStaff(viewer)
  const paymentsAllowed = await paymentsAllowedForViewer({
    viewer,
    organizerUserId: (viewer.userId || '').trim(),
  })
  const status = publicSaveStatus({
    intent: String(formData.get('intent') ?? ''),
    listingOpen: publicSectionIsOpen(openSections, 'listing'),
    statusField: String(formData.get('status') ?? ''),
  })
  const write = publicEventWriteInput({
    fields: validated.fields,
    status,
    openSections,
    formData,
    isStaff,
    paymentsAllowed,
  })
  if (write.galleryMediaIds) {
    const galleryDenied = await assertGalleryBind({
      nextGalleryMediaIds: write.galleryMediaIds,
      currentGalleryMediaIds: [],
      libraryOwnerUserId: (viewer.userId || '').trim(),
    })
    if (galleryDenied) return galleryDenied
  }

  const recurring = recurringFromForm(formData, openSections)
  if (recurring.error) return { error: recurring.error }

  const coverMediaId = validated.fields.coverMediaId
  const payload = {
    ...write,
    coverMediaIds: coverMediaId ? [coverMediaId] : [],
    actorUserId: viewer.userId ?? '',
  }
  const result = recurring.pattern
    ? await createEventSeriesForViewer(viewer, payload, recurring.pattern)
    : await createEventForViewer(viewer, payload)
  if ('error' in result) return { error: result.error }
  revalidatePublicEvents(result.event.id)
  const createdCount =
    'createdCount' in result && typeof result.createdCount === 'number'
      ? result.createdCount
      : 1
  return {
    ok: true,
    message:
      createdCount > 1
        ? `Created series “${result.event.title}” — ${createdCount} dates.`
        : status === 'published'
          ? `Event “${result.event.title}” published.`
          : `Draft “${result.event.title}” saved.`,
    id: result.event.id,
  }
}

export async function updatePublicEventAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing event id.' }

  const current = await findEventById(id)
  if (!current) return { error: 'Event not found.' }
  if (!(await viewerMayEditEvent(current, viewer))) {
    return { error: 'You cannot edit this event.' }
  }

  const parsed = publicBasicFieldsFromForm(formData)
  const publishedIds = await publishedCategoryIdsForViewer()
  if (
    current.categoryId &&
    !publishedIds.includes(current.categoryId)
  ) {
    publishedIds.push(current.categoryId)
  }
  const validated = validatePublicBasicFields({
    fields: parsed,
    publishedCategoryIds: publishedIds,
    allowedVenueIds: await allowedVenueIdsForViewer(
      current.organizerUserId,
      current.venueId,
    ),
  })
  if ('error' in validated) return { error: validated.error }

  const coverDenied = await assertCoverBind({
    nextCoverMediaId: validated.fields.coverMediaId,
    currentCoverMediaId: current.coverMediaId,
    libraryOwnerUserId: current.organizerUserId || (viewer.userId || '').trim(),
  })
  if (coverDenied) return coverDenied

  const openSections = publicOpenSectionsFromForm(formData)
  const isStaff = await viewerIsEventsStaff(viewer)
  const paymentsAllowed = await paymentsAllowedForViewer({
    viewer,
    organizerUserId: current.organizerUserId,
  })
  const status = publicSaveStatus({
    intent: String(formData.get('intent') ?? ''),
    listingOpen: publicSectionIsOpen(openSections, 'listing'),
    statusField: String(formData.get('status') ?? ''),
  })
  const write = publicEventWriteInput({
    id,
    fields: validated.fields,
    status,
    openSections,
    formData,
    isStaff,
    paymentsAllowed,
  })
  if (write.galleryMediaIds) {
    const galleryDenied = await assertGalleryBind({
      nextGalleryMediaIds: write.galleryMediaIds,
      currentGalleryMediaIds: current.galleryMediaIds,
      libraryOwnerUserId: current.organizerUserId || (viewer.userId || '').trim(),
    })
    if (galleryDenied) return galleryDenied
  }

  const recurring = recurringFromForm(formData, openSections)
  if (recurring.error) return { error: recurring.error }

  const result = await updateEventForViewer(viewer, {
    ...write,
    id,
    actorUserId: viewer.userId ?? '',
  })
  if ('error' in result) return { error: result.error }

  if (recurring.pattern) {
    if (result.event.seriesId) {
      revalidatePublicEvents(result.event.id)
      return {
        ok: true,
        message: `Event “${result.event.title}” saved. Already in a series — recurrence fields were ignored.`,
        id: result.event.id,
      }
    }
    const expanded = await expandEventIntoSeries(
      id,
      { ...write, id, title: write.title, actorUserId: viewer.userId ?? '' },
      recurring.pattern,
    )
    if ('error' in expanded) return { error: expanded.error }
    revalidatePublicEvents(expanded.event.id)
    return {
      ok: true,
      message: `Saved and created series — ${expanded.createdCount} dates.`,
      id: expanded.event.id,
    }
  }

  revalidatePublicEvents(result.event.id)
  return {
    ok: true,
    message:
      status === 'published'
        ? `Event “${result.event.title}” published.`
        : `Event “${result.event.title}” saved.`,
    id: result.event.id,
  }
}

function ticketFieldsFromForm(formData: FormData) {
  return {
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
    sortOrder: String(formData.get('sortOrder') ?? '0'),
  }
}

async function requirePublicEventEditor(
  eventId: string,
): Promise<
  | { ok: true; viewer: Awaited<ReturnType<typeof getAccessViewer>> }
  | { ok: false; state: EventsPublicActionState }
> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate
  const event = await findEventById(eventId)
  if (!event) return { ok: false, state: { error: 'Event not found.' } }
  if (!(await viewerMayEditEvent(event, gate.viewer))) {
    return { ok: false, state: { error: 'You cannot edit this event.' } }
  }
  return { ok: true, viewer: gate.viewer }
}

export async function createPublicTicketTierAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const eventId = String(formData.get('eventId') ?? '').trim()
  const gate = await requirePublicEventEditor(eventId)
  if (!gate.ok) return gate.state
  const result = await createTicketTier({
    eventId,
    ...ticketFieldsFromForm(formData),
  })
  if ('error' in result) return { error: result.error }
  revalidatePublicEvents(eventId)
  return {
    ok: true,
    message: `Ticket type “${result.tier.title}” created.`,
    id: result.tier.id,
  }
}

export async function updatePublicTicketTierAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const eventId = String(formData.get('eventId') ?? '').trim()
  const gate = await requirePublicEventEditor(eventId)
  if (!gate.ok) return gate.state
  const id = String(formData.get('id') ?? '').trim()
  const result = await updateTicketTier({
    id,
    eventId,
    ...ticketFieldsFromForm(formData),
  })
  if ('error' in result) return { error: result.error }
  revalidatePublicEvents(eventId)
  return {
    ok: true,
    message: `Ticket type “${result.tier.title}” saved.`,
    id: result.tier.id,
  }
}

export async function deletePublicTicketTierAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const id = String(formData.get('id') ?? '').trim()
  const tier = id ? await findTicketTierById(id) : null
  const gate = await requirePublicEventEditor(tier?.eventId || '')
  if (!gate.ok) return gate.state
  const result = await deleteTicketTier(id)
  if ('error' in result) return { error: result.error }
  revalidatePublicEvents(tier?.eventId)
  return { ok: true, message: 'Ticket type deleted.', id }
}

export async function searchPublicEventManagersAction(
  query: string,
): Promise<Array<{ userId: string; handle: string; displayName: string }>> {
  const viewer = await getAccessViewer()
  const organizerUserId = (viewer.userId || '').trim()
  if (!organizerUserId) return []
  if (!(await viewerMayAssignStandingManagers(viewer, organizerUserId))) {
    return []
  }
  try {
    return await searchPublicPersonas({ q: query, limit: 8 })
  } catch {
    return []
  }
}

export async function assignPublicStandingManagerAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  const organizerUserId = (viewer.userId || '').trim()
  if (!(await viewerMayAssignStandingManagers(viewer, organizerUserId))) {
    return { error: 'Only the organizer may assign managers.' }
  }

  const handle = String(formData.get('handle') ?? '').trim()
  const managerUserIdRaw = String(formData.get('managerUserId') ?? '').trim()
  let managerUserId = managerUserIdRaw
  if (!managerUserId && handle) {
    const found = await getPersonaByHandle(handle, viewer)
    managerUserId = (found?.persona.userId || '').trim()
  }
  if (!managerUserId) return { error: 'Choose a member by username.' }

  const result = await addStandingManager({ organizerUserId, managerUserId })
  if ('error' in result) return { error: result.error }
  revalidatePublicEvents()
  return { ok: true, message: 'Manager assigned.' }
}

export async function removePublicStandingManagerAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  const organizerUserId = (viewer.userId || '').trim()
  if (!(await viewerMayAssignStandingManagers(viewer, organizerUserId))) {
    return { error: 'Only the organizer may assign managers.' }
  }
  const managerUserId = String(formData.get('managerUserId') ?? '').trim()
  const result = await removeStandingManager({ organizerUserId, managerUserId })
  if ('error' in result) return { error: result.error }
  revalidatePublicEvents()
  return { ok: true, message: 'Manager removed.' }
}

function parseAccessTagsFromPublicForm(formData: FormData): unknown {
  const raw = String(formData.get('accessTagsJson') ?? '').trim()
  if (!raw) return ['public']
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return raw.split(/[,|]/).map((s) => s.trim()).filter(Boolean)
  }
}

function publicVenueFieldsFromForm(formData: FormData) {
  return {
    name: String(formData.get('name') ?? ''),
    kind: String(formData.get('kind') ?? ''),
    address: String(formData.get('address') ?? ''),
    description: String(formData.get('description') ?? ''),
    latitude: String(formData.get('latitude') ?? ''),
    longitude: String(formData.get('longitude') ?? ''),
    coverMediaId: String(formData.get('coverMediaId') ?? ''),
    galleryMediaIds: String(formData.get('galleryMediaIdsJson') ?? '[]'),
    accessTags: parseAccessTagsFromPublicForm(formData),
  }
}

export async function createPublicVenueAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  if (!(await viewerMayCreateOrganizerPlace(viewer))) {
    return { error: 'You cannot add a field or avenue.' }
  }
  const fields = publicVenueFieldsFromForm(formData)
  const created = organizerPlaceCreateInput({
    viewerUserId: viewer.userId || '',
    kind: fields.kind,
  })
  if ('error' in created) return { error: created.error }
  if (!fields.name.trim()) return { error: 'Name is required.' }

  const coverDenied = await assertCoverBind({
    nextCoverMediaId: fields.coverMediaId,
    currentCoverMediaId: '',
    libraryOwnerUserId: created.ownerUserId,
  })
  if (coverDenied) return coverDenied
  let galleryIds: string[] = []
  try {
    const parsed = JSON.parse(fields.galleryMediaIds) as unknown
    if (Array.isArray(parsed)) {
      galleryIds = parsed.map((id) => String(id ?? '').trim()).filter(Boolean)
    }
  } catch {
    galleryIds = []
  }
  const galleryDenied = await assertGalleryBind({
    nextGalleryMediaIds: galleryIds,
    currentGalleryMediaIds: [],
    libraryOwnerUserId: created.ownerUserId,
  })
  if (galleryDenied) return galleryDenied

  const result = await createVenue({
    ...fields,
    kind: created.kind,
    ownerUserId: created.ownerUserId,
  })
  if ('error' in result) return { error: result.error }
  revalidatePublicVenues(result.venue.id)
  return {
    ok: true,
    message: `${created.kind === 'avenue' ? 'Avenue' : 'Field'} “${result.venue.name}” saved.`,
    id: result.venue.id,
  }
}

export async function updatePublicVenueAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing place id.' }
  const current = await findVenueById(id)
  if (!current) return { error: 'Place not found.' }
  if (!(await viewerMayManageVenue(current, viewer))) {
    return { error: 'You cannot edit this place.' }
  }
  const fields = publicVenueFieldsFromForm(formData)
  if (!fields.name.trim()) return { error: 'Name is required.' }
  const kind = parseOrganizerPlaceKind(fields.kind) ?? current.kind
  if (!parseOrganizerPlaceKind(kind) && !(await viewerIsEventsStaff(viewer))) {
    return { error: 'Choose Field or Avenue.' }
  }

  const coverDenied = await assertCoverBind({
    nextCoverMediaId: fields.coverMediaId,
    currentCoverMediaId: current.coverMediaId,
    libraryOwnerUserId: current.ownerUserId || (viewer.userId || '').trim(),
  })
  if (coverDenied) return coverDenied
  let galleryIds: string[] = []
  try {
    const parsed = JSON.parse(fields.galleryMediaIds) as unknown
    if (Array.isArray(parsed)) {
      galleryIds = parsed.map((idValue) => String(idValue ?? '').trim()).filter(Boolean)
    }
  } catch {
    galleryIds = []
  }
  const galleryDenied = await assertGalleryBind({
    nextGalleryMediaIds: galleryIds,
    currentGalleryMediaIds: current.galleryMediaIds,
    libraryOwnerUserId: current.ownerUserId || (viewer.userId || '').trim(),
  })
  if (galleryDenied) return galleryDenied

  const isStaff = await viewerIsEventsStaff(viewer)
  const result = await updateVenue({
    id,
    ...fields,
    kind: isStaff ? fields.kind || current.kind : kind,
    ownerUserId: current.ownerUserId,
  })
  if ('error' in result) return { error: result.error }
  revalidatePublicVenues(result.venue.id)
  return {
    ok: true,
    message: `“${result.venue.name}” saved.`,
    id: result.venue.id,
  }
}

export async function deletePublicVenueAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing place id.' }
  const current = await findVenueById(id)
  if (!current) return { error: 'Place not found.' }
  if (!(await viewerMayManageVenue(current, viewer))) {
    return { error: 'You cannot delete this place.' }
  }
  const result = await deleteVenue(id)
  if ('error' in result) return { error: result.error }
  revalidatePublicVenues(id)
  return { ok: true, message: 'Place deleted.', id }
}

export async function geocodePublicVenueAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing place id.' }
  const venue = await findVenueById(id)
  if (!venue) return { error: 'Place not found.' }
  if (!(await viewerMayManageVenue(venue, viewer))) {
    return { error: 'You cannot edit this place.' }
  }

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
    revalidatePublicVenues(id)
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

/**
 * Public Draft description. Lands in the editor only — never writes or publishes.
 */
export async function draftPublicEventDescriptionAction(
  input: EventDescriptionDraftInput,
): Promise<EventDescriptionDraftResult> {
  const moduleOff = await requireEventsModuleOn()
  if (moduleOff) return { error: moduleOff.error }

  const viewer = await getAccessViewer()
  const userId = (viewer.userId || '').trim()
  if (!userId || !viewer.isRegistered) {
    return { error: 'Sign in to manage events.' }
  }

  const eventId = (input.eventId || '').trim()
  if (eventId) {
    const current = await findEventById(eventId)
    if (!current) return { error: 'Event not found.' }
    if (!(await viewerMayEditEvent(current, viewer))) {
      return { error: 'You cannot edit this event.' }
    }
  } else if (!(await viewerMayCreateEvent(viewer))) {
    return { error: 'You cannot create events.' }
  }

  const limited = await checkEventsAiDraftRateLimit(userId)
  if (!limited.ok) return { error: EVENTS_AI_DRAFT_RATE_LIMITED_MESSAGE }

  return draftEventDescription({ ...input, eventId: eventId || undefined })
}

async function requirePublicRegistrantDesk(
  eventId: string,
): Promise<
  | {
      ok: true
      viewer: Awaited<ReturnType<typeof getAccessViewer>>
      event: NonNullable<Awaited<ReturnType<typeof findEventById>>>
    }
  | { ok: false; state: EventsPublicActionState }
> {
  const gate = await requirePublicEventEditor(eventId)
  if (!gate.ok) return gate
  const event = await findEventById(eventId)
  if (!event) return { ok: false, state: { error: 'Event not found.' } }
  return { ok: true, viewer: gate.viewer, event }
}

function revalidatePublicRegistrantDesk(event: { id: string; slug: string }) {
  revalidatePublicEvents(event.id)
  const slug = (event.slug || '').trim()
  if (slug) revalidatePath(`/events/${slug}`)
}

export async function searchPublicEventRegistrantsAction(
  eventId: string,
  query: string,
): Promise<PublicRegistrantSearchHit[]> {
  const viewer = await getAccessViewer()
  try {
    return await searchPublicEventRegistrants({ eventId, query, viewer })
  } catch {
    return []
  }
}

export async function updatePublicEventRegistrationAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const eventId = String(formData.get('eventId') ?? '').trim()
  const gate = await requirePublicRegistrantDesk(eventId)
  if (!gate.ok) return gate.state

  const id = String(formData.get('id') ?? '').trim()
  const existing = id ? await findRegistrationById(id) : null
  if (
    !existing ||
    !decidePublicRegistrationOnEvent({
      registrationEventId: existing.eventId,
      pageEventId: eventId,
    })
  ) {
    return { error: 'That registration is not on this event.' }
  }

  const statusRaw = String(formData.get('status') ?? existing.status).trim()
  if (existing.status === 'pending_payment' && !isPublicRegistrantStatus(statusRaw)) {
    return { error: 'Paid seats stay pending until checkout.' }
  }
  const status = isPublicRegistrantStatus(statusRaw)
    ? statusRaw
    : isPublicRegistrantStatus(existing.status)
      ? existing.status
      : 'registered'
  const guests = Number(String(formData.get('guests') ?? existing.guests))
  const result = await updateEventRegistration({
    id,
    name: existing.name,
    email: existing.email,
    guests: Number.isFinite(guests) ? guests : existing.guests,
    attendance: String(formData.get('attendance') ?? existing.attendance),
    notes: String(formData.get('notes') ?? existing.notes),
    ticketTierId: String(formData.get('ticketTierId') ?? existing.ticketTierId),
    userId: existing.userId,
    status,
  })
  if ('error' in result) return { error: result.error }
  revalidatePublicRegistrantDesk(gate.event)
  return {
    ok: true,
    message: `Registration for ${result.registration.name || result.registration.email} saved.`,
    id: result.registration.id,
  }
}

export async function addPublicEventRegistrationAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const eventId = String(formData.get('eventId') ?? '').trim()
  const gate = await requirePublicRegistrantDesk(eventId)
  if (!gate.ok) return gate.state

  const member = await resolvePublicRegistrantMember({
    userId: String(formData.get('userId') ?? ''),
    handle: String(formData.get('handle') ?? ''),
    viewer: gate.viewer,
  })
  if (!member) return { error: 'Choose a member by username.' }

  const existing = await findLatestRegistrationForUserOnEvent(
    member.userId,
    eventId,
  )
  if (existing) {
    return { error: 'That member already has a registration on this event.' }
  }

  const contact = await loadMemberRegistrationContact(member.userId)
  const name = (contact?.name || member.displayName || member.handle || 'Guest').trim()
  const email = (contact?.email || '').trim()
  if (!email || !email.includes('@')) {
    return { error: 'That member has no email on the account.' }
  }

  const result = await createEventRegistration({
    eventId,
    ticketTierId: String(formData.get('ticketTierId') ?? ''),
    userId: member.userId,
    name,
    email,
    guests: 1,
    attendance: 'in_person',
    notes: '',
    admin: true,
    status: 'registered',
  })
  if ('error' in result) return { error: result.error }
  revalidatePublicRegistrantDesk(gate.event)
  return {
    ok: true,
    message: `Registrant “${result.registration.name}” added.`,
    id: result.registration.id,
  }
}

export async function updatePublicEventRegistrationStatusAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const eventId = String(formData.get('eventId') ?? '').trim()
  const gate = await requirePublicRegistrantDesk(eventId)
  if (!gate.ok) return gate.state

  const id = String(formData.get('id') ?? '').trim()
  const existing = id ? await findRegistrationById(id) : null
  if (
    !existing ||
    !decidePublicRegistrationOnEvent({
      registrationEventId: existing.eventId,
      pageEventId: eventId,
    })
  ) {
    return { error: 'That registration is not on this event.' }
  }

  const status = String(formData.get('status') ?? '').trim()
  if (!isPublicRegistrantStatus(status)) {
    return { error: 'Invalid status.' }
  }
  const result = await updateRegistrationStatus(id, status)
  if ('error' in result) return { error: result.error }
  revalidatePublicRegistrantDesk(gate.event)
  return {
    ok: true,
    message: `Registration for ${result.registration.name || result.registration.email} → ${result.registration.status}.`,
    id: result.registration.id,
  }
}

export async function checkInPublicEventRegistrationAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const eventId = String(formData.get('eventId') ?? '').trim()
  const gate = await requirePublicRegistrantDesk(eventId)
  if (!gate.ok) return gate.state

  const id = String(formData.get('id') ?? '').trim()
  const existing = id ? await findRegistrationById(id) : null
  if (
    !existing ||
    !decidePublicRegistrationOnEvent({
      registrationEventId: existing.eventId,
      pageEventId: eventId,
    })
  ) {
    return { error: 'That registration is not on this event.' }
  }

  const result = await checkInRegistration(id)
  if ('error' in result) return { error: result.error }
  revalidatePublicRegistrantDesk(gate.event)
  return {
    ok: true,
    message: `Checked in “${result.registration.name}”.`,
    id: result.registration.id,
  }
}

function revalidatePublicBooks(bookId?: string) {
  revalidatePublicEvents()
  if (bookId) revalidatePath(`/account/events/books/${bookId}`)
}

export async function createPublicMembershipBookAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  if (!(await viewerMayCreateMembershipBook(viewer))) {
    return { error: 'You cannot create membership books.' }
  }
  const title = String(formData.get('title') ?? '').trim()
  if (!title) return { error: 'Title is required.' }
  const organizerUserId = (viewer.userId || '').trim()
  const result = await createMembershipBook({ organizerUserId, title })
  if ('error' in result) return { error: result.error }
  revalidatePublicBooks(result.book.id)
  return {
    ok: true,
    message: `“${result.book.title}” saved.`,
    id: result.book.id,
  }
}

export async function updatePublicMembershipBookAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing book id.' }
  const current = await findMembershipBookById(id)
  if (!current) return { error: 'Book not found.' }
  if (!(await viewerMayEditMembershipBook(current, viewer))) {
    return { error: 'You cannot edit this book.' }
  }
  const title = String(formData.get('title') ?? '').trim()
  if (!title) return { error: 'Title is required.' }
  const published = formData.get('published') === '1'
  const result = await updateMembershipBook({ id, title, published })
  if ('error' in result) return { error: result.error }
  revalidatePublicBooks(id)
  return {
    ok: true,
    message: published ? `“${result.book.title}” published.` : `“${result.book.title}” saved.`,
    id,
  }
}

export async function deletePublicMembershipBookAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing book id.' }
  const current = await findMembershipBookById(id)
  if (!current) return { error: 'Book not found.' }
  if (!(await viewerMayEditMembershipBook(current, viewer))) {
    return { error: 'You cannot delete this book.' }
  }
  const result = await deleteMembershipBook(id)
  if ('error' in result) return { error: result.error }
  revalidatePublicBooks(id)
  return { ok: true, message: 'Book deleted.', id }
}

export async function createPublicMembershipRuleAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  const bookId = String(formData.get('bookId') ?? '').trim()
  if (!bookId) return { error: 'Missing book id.' }
  const book = await findMembershipBookById(bookId)
  if (!book) return { error: 'Book not found.' }
  if (!(await viewerMayEditMembershipBook(book, viewer))) {
    return { error: 'You cannot edit this book.' }
  }
  const parsed = membershipRuleFromForm(formData)
  if ('error' in parsed) return { error: parsed.error }
  const result = await createMembershipRule({ bookId, ...parsed })
  if ('error' in result) return { error: result.error }
  revalidatePublicBooks(bookId)
  return { ok: true, message: 'Rule saved.', id: result.rule.id }
}

export async function deletePublicMembershipRuleAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing rule id.' }
  const rule = await findMembershipRuleById(id)
  if (!rule) return { error: 'Rule not found.' }
  const book = await findMembershipBookById(rule.bookId)
  if (!book) return { error: 'Book not found.' }
  if (!(await viewerMayEditMembershipBook(book, viewer))) {
    return { error: 'You cannot edit this book.' }
  }
  const result = await deleteMembershipRule(id)
  if ('error' in result) return { error: result.error }
  revalidatePublicBooks(book.id)
  return { ok: true, message: 'Rule deleted.', id }
}

export async function createPublicMembershipLevelAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  const bookId = String(formData.get('bookId') ?? '').trim()
  if (!bookId) return { error: 'Missing book id.' }
  const book = await findMembershipBookById(bookId)
  if (!book) return { error: 'Book not found.' }
  if (!(await viewerMayEditMembershipBook(book, viewer))) {
    return { error: 'You cannot edit levels on this book.' }
  }
  const parsed = membershipLevelFromForm(formData)
  if ('error' in parsed) return { error: parsed.error }
  const badgeBind = await assertCoverBind({
    nextCoverMediaId: parsed.badgeMediaId,
    currentCoverMediaId: '',
    libraryOwnerUserId: book.organizerUserId,
  })
  if (badgeBind) {
    return { error: 'Choose a badge image from the organizer library.' }
  }
  const result = await createMembershipLevel({ bookId, ...parsed })
  if ('error' in result) return { error: result.error }
  revalidatePublicBooks(bookId)
  return { ok: true, message: 'Level saved.', id: result.level.id }
}

export async function deletePublicMembershipLevelAction(
  _prev: EventsPublicActionState,
  formData: FormData,
): Promise<EventsPublicActionState> {
  const gate = await requirePublicWriter()
  if (!gate.ok) return gate.state
  const { viewer } = gate
  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing level id.' }
  const level = await findMembershipLevelById(id)
  if (!level) return { error: 'Level not found.' }
  const book = await findMembershipBookById(level.bookId)
  if (!book) return { error: 'Book not found.' }
  if (!(await viewerMayEditMembershipBook(book, viewer))) {
    return { error: 'You cannot edit levels on this book.' }
  }
  const result = await deleteMembershipLevel(id)
  if ('error' in result) return { error: result.error }
  revalidatePublicBooks(book.id)
  return { ok: true, message: 'Level deleted.', id }
}
