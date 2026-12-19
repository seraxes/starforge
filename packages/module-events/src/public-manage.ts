/**
 * Public organizer manage helpers — hrefs, basic-field parse, and list/edit gates.
 * Client-safe so unit tests do not need a database.
 */

import {
  decideViewerMayCreateEvent,
  decideViewerMayEditEvent,
} from './edit-access'
import { priceRulesFromForm, type TierPriceRules } from './price-rules'
import { isEventStatus, type EventStatus } from './types'

export const PUBLIC_EVENTS_ACCOUNT_PATH = '/account/events'
export const PUBLIC_EVENTS_MANAGE_PATH = '/account/events/manage'
export const PUBLIC_EVENTS_NEW_PATH = '/account/events/new'
export const PUBLIC_EVENTS_TEAM_PATH = '/account/events/manage/team'
export const PUBLIC_EVENTS_VENUES_PATH = '/account/events/venues'
export const PUBLIC_EVENTS_VENUES_NEW_PATH = '/account/events/venues/new'
export const PUBLIC_EVENTS_BOOKS_PATH = '/account/events/books'

export function publicEventsManageEditPath(eventId: string): string {
  const id = eventId.trim()
  return `${PUBLIC_EVENTS_MANAGE_PATH}/${encodeURIComponent(id)}`
}

export function publicEventsVenueEditPath(venueId: string): string {
  const id = venueId.trim()
  return `${PUBLIC_EVENTS_VENUES_PATH}/${encodeURIComponent(id)}`
}

export function publicEventsBookEditPath(bookId: string): string {
  const id = bookId.trim()
  return `${PUBLIC_EVENTS_BOOKS_PATH}/${encodeURIComponent(id)}`
}

/** Staff venue Edit stays on the admin venues list. */
export function adminVenuesPath(): string {
  return '/admin/events/venues'
}

/** Staff list title and Edit stay on the admin editor. */
export function adminEventEditPath(eventId: string): string {
  const id = eventId.trim()
  return `/admin/events/${encodeURIComponent(id)}`
}

export function publicEventStatusFromIntent(
  intent: string | null | undefined,
): 'draft' | 'published' {
  return String(intent ?? '')
    .trim()
    .toLowerCase() === 'publish'
    ? 'published'
    : 'draft'
}

export type PublicBasicEventFields = {
  title: string
  categoryId: string
  startsAt: string
  endsAt: string
  timezone: string
  venueId: string
  coverMediaId: string
  description: string
  capacity: string
  price: string
  registrationOpensAt: string
  registrationClosesAt: string
}

export function datetimeLocalToIso(raw: string): string {
  const s = raw.trim()
  if (!s) return ''
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

export function publicBasicFieldsFromForm(formData: {
  get(name: string): FormDataEntryValue | null
}): PublicBasicEventFields {
  return {
    title: String(formData.get('title') ?? '').trim(),
    categoryId: String(formData.get('categoryId') ?? '').trim(),
    startsAt: datetimeLocalToIso(String(formData.get('startsAt') ?? '')),
    endsAt: datetimeLocalToIso(String(formData.get('endsAt') ?? '')),
    timezone: String(formData.get('timezone') ?? '').trim() || 'UTC',
    venueId: String(formData.get('venueId') ?? '').trim(),
    coverMediaId: String(formData.get('coverMediaId') ?? '').trim(),
    description: String(formData.get('description') ?? ''),
    capacity: String(formData.get('capacity') ?? '').trim(),
    price: String(formData.get('price') ?? '').trim(),
    registrationOpensAt: datetimeLocalToIso(
      String(formData.get('registrationOpensAt') ?? ''),
    ),
    registrationClosesAt: datetimeLocalToIso(
      String(formData.get('registrationClosesAt') ?? ''),
    ),
  }
}

export function resolvePublicCategoryId(input: {
  requested: string
  publishedCategoryIds: readonly string[]
}): { id: string } | { error: string } {
  const published = input.publishedCategoryIds.map((id) => id.trim()).filter(Boolean)
  const requested = input.requested.trim()
  if (published.length === 0) return { id: requested }
  if (published.length === 1 && !requested) return { id: published[0]! }
  if (!requested) return { error: 'Choose a category.' }
  if (!published.includes(requested)) {
    return { error: 'Selected category was not found.' }
  }
  return { id: requested }
}

export function validatePublicBasicFields(input: {
  fields: PublicBasicEventFields
  publishedCategoryIds: readonly string[]
  allowedVenueIds: readonly string[]
}): { fields: PublicBasicEventFields } | { error: string } {
  const title = input.fields.title.slice(0, 200)
  if (!title) return { error: 'Title is required.' }
  if (!input.fields.startsAt) return { error: 'Start date is required.' }
  const category = resolvePublicCategoryId({
    requested: input.fields.categoryId,
    publishedCategoryIds: input.publishedCategoryIds,
  })
  if ('error' in category) return category
  const venueId = input.fields.venueId
  if (venueId && !input.allowedVenueIds.includes(venueId)) {
    return { error: 'Selected venue was not found.' }
  }
  if (
    input.fields.registrationOpensAt &&
    input.fields.registrationClosesAt &&
    input.fields.registrationClosesAt < input.fields.registrationOpensAt
  ) {
    return { error: 'Registration close must be on or after registration open.' }
  }
  return {
    fields: {
      ...input.fields,
      title,
      categoryId: category.id,
    },
  }
}

/**
 * Public update writes the basic section only. Extra stored fields stay
 * because they are omitted from the update payload.
 */
export function publicBasicUpdateInput(input: {
  id: string
  fields: PublicBasicEventFields
  status: EventStatus
}): {
  id: string
  title: string
  categoryId: string
  startsAt: string
  endsAt: string
  timezone: string
  venueId: string
  coverMediaId: string
  coverMediaIds: string[]
  description: string
  capacity: string
  price: string
  registrationOpensAt: string
  registrationClosesAt: string
  status: EventStatus
} {
  const coverMediaId = input.fields.coverMediaId.trim()
  return {
    id: input.id.trim(),
    title: input.fields.title,
    categoryId: input.fields.categoryId,
    startsAt: input.fields.startsAt,
    endsAt: input.fields.endsAt,
    timezone: input.fields.timezone,
    venueId: input.fields.venueId,
    coverMediaId,
    coverMediaIds: coverMediaId ? [coverMediaId] : [],
    description: input.fields.description,
    capacity: input.fields.capacity,
    price: input.fields.price,
    registrationOpensAt: input.fields.registrationOpensAt,
    registrationClosesAt: input.fields.registrationClosesAt,
    status: input.status,
  }
}

export const PUBLIC_EVENT_SECTIONS = [
  'listing',
  'registration',
  'tickets',
  'recurring',
  'gallery',
  'selfService',
  'people',
  'payments',
] as const

export type PublicEventSection = (typeof PUBLIC_EVENT_SECTIONS)[number]

export function isPublicEventSection(value: unknown): value is PublicEventSection {
  return (
    typeof value === 'string' &&
    (PUBLIC_EVENT_SECTIONS as readonly string[]).includes(value)
  )
}

export function parseOpenPublicSections(raw: unknown): PublicEventSection[] {
  let source: unknown = raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return []
    try {
      source = JSON.parse(trimmed) as unknown
    } catch {
      source = trimmed.split(/[,|\s]+/)
    }
  }
  if (!Array.isArray(source)) return []
  const seen = new Set<PublicEventSection>()
  const open: PublicEventSection[] = []
  for (const item of source) {
    if (!isPublicEventSection(item) || seen.has(item)) continue
    seen.add(item)
    open.push(item)
  }
  return open
}

export function publicOpenSectionsFromForm(formData: {
  get(name: string): FormDataEntryValue | null
}): PublicEventSection[] {
  return parseOpenPublicSections(formData.get('openSectionsJson'))
}

export function publicSectionIsOpen(
  open: readonly PublicEventSection[],
  section: PublicEventSection,
): boolean {
  return open.includes(section)
}

function parseJsonIdList(raw: unknown): string[] {
  if (typeof raw !== 'string') return []
  const trimmed = raw.trim()
  if (!trimmed) return []
  try {
    const parsed = JSON.parse(trimmed) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.map((id) => String(id ?? '').trim()).filter(Boolean)
  } catch {
    return trimmed
      .split(/[,|\s]+/)
      .map((id) => id.trim())
      .filter(Boolean)
  }
}

function parseAccessTagsJson(raw: unknown): unknown {
  const text = String(raw ?? '').trim()
  if (!text) return ['public']
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text.split(/[,|]/).map((s) => s.trim()).filter(Boolean)
  }
}

function flag01(formData: { get(name: string): FormDataEntryValue | null }, name: string): '1' | '0' {
  return formData.get(name) === '1' ? '1' : '0'
}

/**
 * Publish always publishes. When More listing is closed, Save draft stays draft.
 * When More listing is open, Save draft keeps the status field (draft / published / cancelled).
 */
export function publicSaveStatus(input: {
  intent: string | null | undefined
  listingOpen: boolean
  statusField?: string | null
}): EventStatus {
  if (publicEventStatusFromIntent(input.intent) === 'published') return 'published'
  if (input.listingOpen && isEventStatus(input.statusField)) return input.statusField
  return 'draft'
}

export function decidePublicFeaturedWrite(input: {
  isStaff: boolean
  listingOpen: boolean
}): boolean {
  return Boolean(input.isStaff && input.listingOpen)
}

/** Payments section: staff, or the organizer holds collect. */
export function decidePublicPaymentsSection(input: {
  isStaff: boolean
  organizerHasCollect: boolean
}): boolean {
  return Boolean(input.isStaff || input.organizerHasCollect)
}

/** Gallery bind: staff may keep any id; members must own a new id. Unchanged ids stay. */
export function decidePublicGalleryBind(input: {
  isStaff: boolean
  nextGalleryMediaIds: readonly string[]
  currentGalleryMediaIds: readonly string[]
  ownedMediaIds: readonly string[]
}): boolean {
  if (input.isStaff) return true
  const current = new Set(input.currentGalleryMediaIds.map((id) => id.trim()).filter(Boolean))
  const owned = new Set(input.ownedMediaIds.map((id) => id.trim()).filter(Boolean))
  for (const raw of input.nextGalleryMediaIds) {
    const id = raw.trim()
    if (!id) continue
    if (current.has(id)) continue
    if (!owned.has(id)) return false
  }
  return true
}

export type PublicEventWriteInput = ReturnType<typeof publicBasicUpdateInput> & {
  listed?: '1' | '0'
  featured?: '1' | '0'
  accessPassword?: string
  clearAccessPassword?: '1' | ''
  accessTags?: unknown
  waitlistEnabled?: '1' | '0'
  requireApproval?: '1' | '0'
  registrationOpensAt?: string
  registrationClosesAt?: string
  registrationFormId?: string
  signupNote?: string
  termsUrl?: string
  currency?: string
  priceRules?: TierPriceRules
  galleryMediaIds?: string[]
  selfCancelEnabled?: '1' | '0'
  switchEnabled?: '1' | '0'
  cancellationClosesAt?: string
  selfCancelRefund?: '1' | '0'
  organizerPartyIds?: string
  speakerPartyIds?: string
  sponsorPartyIds?: string
  merchantUserId?: string
}

/**
 * Basic fields always write. Open sections add their fields.
 * Closed sections stay omitted so the store keeps the stored values.
 */
export function publicEventWriteInput(input: {
  id?: string
  fields: PublicBasicEventFields
  status: EventStatus
  openSections: readonly PublicEventSection[]
  formData: {
    get(name: string): FormDataEntryValue | null
    getAll?(name: string): FormDataEntryValue[]
  }
  isStaff: boolean
  paymentsAllowed: boolean
}): PublicEventWriteInput {
  const listingOpen = publicSectionIsOpen(input.openSections, 'listing')
  const payload: PublicEventWriteInput = publicBasicUpdateInput({
    id: input.id ?? '',
    fields: input.fields,
    status: input.status,
  })
  if (!input.id) {
    delete (payload as { id?: string }).id
  }

  const formData = input.formData
  if (listingOpen) {
    payload.listed = formData.get('listed') === '0' ? '0' : '1'
    payload.accessPassword = String(formData.get('accessPassword') ?? '')
    payload.clearAccessPassword =
      formData.get('clearAccessPassword') === '1' ? '1' : ''
    payload.accessTags = parseAccessTagsJson(formData.get('accessTagsJson'))
    if (decidePublicFeaturedWrite({ isStaff: input.isStaff, listingOpen })) {
      payload.featured = flag01(formData, 'featured')
    }
  }
  if (publicSectionIsOpen(input.openSections, 'registration')) {
    payload.waitlistEnabled = flag01(formData, 'waitlistEnabled')
    payload.requireApproval = flag01(formData, 'requireApproval')
    payload.registrationFormId = String(formData.get('registrationFormId') ?? '').trim()
    payload.signupNote = String(formData.get('signupNote') ?? '')
    payload.termsUrl = String(formData.get('termsUrl') ?? '').trim()
  }
  if (publicSectionIsOpen(input.openSections, 'tickets')) {
    payload.currency = String(formData.get('currency') ?? '').trim()
    payload.priceRules = priceRulesFromForm(formData)
  }
  if (publicSectionIsOpen(input.openSections, 'gallery')) {
    payload.galleryMediaIds = parseJsonIdList(formData.get('galleryMediaIdsJson'))
  }
  if (publicSectionIsOpen(input.openSections, 'selfService')) {
    payload.selfCancelEnabled = flag01(formData, 'selfCancelEnabled')
    payload.switchEnabled = flag01(formData, 'switchEnabled')
    payload.cancellationClosesAt = datetimeLocalToIso(
      String(formData.get('cancellationClosesAt') ?? ''),
    )
    payload.selfCancelRefund = flag01(formData, 'selfCancelRefund')
  }
  if (publicSectionIsOpen(input.openSections, 'people')) {
    payload.organizerPartyIds = JSON.stringify(
      parseJsonIdList(formData.get('organizerPartyIdsJson')),
    )
    payload.speakerPartyIds = '[]'
    payload.sponsorPartyIds = JSON.stringify(
      parseJsonIdList(formData.get('sponsorPartyIdsJson')),
    )
  }
  if (
    publicSectionIsOpen(input.openSections, 'payments') &&
    input.paymentsAllowed
  ) {
    payload.merchantUserId = String(formData.get('merchantUserId') ?? '').trim()
  }
  return payload
}

export function decideViewerMayOpenManageDesk(input: {
  isStaff: boolean
  hasEventsManage: boolean
  isStandingManager: boolean
  organizesAnyEvent: boolean
}): boolean {
  return Boolean(
    input.isStaff ||
      input.hasEventsManage ||
      input.isStandingManager ||
      input.organizesAnyEvent,
  )
}

export function decideViewerMayAssignStandingManagers(input: {
  isStaff: boolean
  viewerUserId: string | null | undefined
  organizerUserId: string | null | undefined
  hasEventsManage: boolean
}): boolean {
  if (input.isStaff) return true
  const viewerUserId = String(input.viewerUserId ?? '').trim()
  const organizerUserId = String(input.organizerUserId ?? '').trim()
  if (!viewerUserId || !organizerUserId) return false
  if (viewerUserId !== organizerUserId) return false
  return Boolean(input.hasEventsManage)
}

export function decidePublicCreate(input: {
  isStaff: boolean
  hasEventsManage: boolean
}): boolean {
  return decideViewerMayCreateEvent(input)
}

export function decidePublicEdit(input: {
  isStaff: boolean
  viewerUserId: string | null | undefined
  organizerUserId: string | null | undefined
  standingManagerIds: readonly string[]
}): boolean {
  return decideViewerMayEditEvent(input)
}

/** Cover bind: staff may keep any id; members must own a new id. Unchanged ids stay. */
export function decidePublicCoverBind(input: {
  isStaff: boolean
  nextCoverMediaId: string
  currentCoverMediaId: string
  memberOwnsNext: boolean
}): boolean {
  const next = input.nextCoverMediaId.trim()
  if (!next) return true
  if (input.isStaff) return true
  if (next === input.currentCoverMediaId.trim()) return true
  return input.memberOwnsNext
}
