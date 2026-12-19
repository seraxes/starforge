import type { Metadata } from 'next'
import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import { getAccessViewer } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { eq } from 'drizzle-orm'
import { db, sfUsers } from '@/core/db'
import { getOwnProfileContact } from '@/modules/profiles/api.server'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { withLocalePrefix } from '@/core/i18n/path'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'
import { findEventCategoryById, publicCategoryLabel } from '../categories'
import { viewerMayEditEvent } from '../edit-access-server'
import { ensureEventsFormHooks } from '../form-hooks'
import { loadPublicRegistrantDesk } from '../public-registrants-server'
import { listEventPartiesByIds } from '../parties'
import {
  filterDiscoverableEvents,
  viewerPassesEventPassword,
  viewerPassesEventVisibility,
} from '../public-access'
import {
  EventDetail,
  relatedEventLinksFromRecords,
} from './EventDetail'
import { EventPasswordGate } from './EventPasswordGate'
import { eventPublicPathKey } from './path'
import { signupStatusFromRegistrationStatus } from './signup-status'
import { EventRegistrationDialog } from './EventRegistrationDialog'
import { EventRegistrationForm } from './EventRegistrationForm'
import { inspectEventRegistrationSignup } from '../registration-form'
import { EventVenueMap } from './EventVenueMap'
import { EventLiveMap } from '@/modules/maps'
import { EventHostConversation } from './EventHostConversation'
import { EventRegistrantDesk } from './EventRegistrantDesk'
import { listPublicTicketTiersForEvent } from '../public-tiers'
import {
  countRegisteredGuests,
  findActiveRegistrationForUserOnEvent,
  isEventSelfCancelOpen,
  isEventSwitchOpen,
} from '../registrations'
import { resolveEventMediaSrc } from './media-src'
import { loadEventsModuleSettings } from '../settings'
import {
  findEventById,
  findPublishedEventByPublicKey,
  findVenueById,
} from '../store'

type Args = {
  params: Promise<{ locale: string; slug: string }>
  searchParams: Promise<{ tier?: string; cancelled?: string; register?: string }>
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { locale: localeParam, slug } = await params
  const [settings, chrome] = await Promise.all([getSiteSettings(), getSiteChrome()])
  const siteName = chrome.siteName || settings.siteName

  if (!isValidLocaleCode(localeParam)) {
    return { title: `Not found — ${siteName}` }
  }
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.events)) {
    return { title: `Not found — ${siteName}` }
  }

  const event = await findPublishedEventByPublicKey(decodeURIComponent(slug))
  if (!event) {
    return { title: `Not found — ${siteName}` }
  }

  return {
    title: event.title,
    description: `${event.title} — ${siteName}`,
    robots: event.listed ? undefined : { index: false, follow: false },
  }
}

/**
 * Public event detail (product:events) — sectioned layout + registration.
 * Path: `/[locale]/events/[slug|id]`.
 */
export default async function PublicEventDetailPage({ params, searchParams }: Args) {
  const { locale: localeParam, slug } = await params
  if (!isValidLocaleCode(localeParam)) {
    notFound()
  }
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.events)) {
    notFound()
  }

  ensureEventsFormHooks()

  const event = await findPublishedEventByPublicKey(decodeURIComponent(slug))
  if (!event) {
    notFound()
  }

  const viewer = await getAccessViewer()
  if (!(await viewerPassesEventVisibility(event, viewer))) {
    notFound()
  }

  const unlocked = await viewerPassesEventPassword(event, viewer)
  if (!unlocked) {
    return (
      <div className="cms-page sf-events-page">
        <EventPasswordGate eventId={event.id} title={event.title} />
      </div>
    )
  }

  const query = await searchParams
  const preferredTierId = String(query.tier ?? '').trim()
  const openRegister = String(query.register ?? '').trim() === '1'
  const justCancelled = String(query.cancelled ?? '').trim() === '1'

  const venue = event.venueId ? await findVenueById(event.venueId) : null
  const category = event.categoryId
    ? await findEventCategoryById(event.categoryId)
    : null
  const categoryLink =
    category && category.published
      ? await publicCategoryLabel(category, locale)
      : null
  const formsOn = isCatalogModuleEnabled(settings, MODULE_IDS.forms)
  const eventPath = withLocalePrefix(
    `/events/${encodeURIComponent(eventPublicPathKey(event))}`,
    locale,
  )
  const manageHref = `${eventPath}/registration`
  const [
    organizers,
    speakers,
    sponsors,
    relatedRows,
    ticketTiers,
    occupied,
    myReg,
    coverSrc,
    moduleSettings,
    mayEditEvent,
  ] = await Promise.all([
    listEventPartiesByIds(event.organizerPartyIds),
    listEventPartiesByIds(event.speakerPartyIds),
    listEventPartiesByIds(event.sponsorPartyIds),
    Promise.all(event.relatedEventIds.map((rid) => findEventById(rid))),
    listPublicTicketTiersForEvent(event.id),
    countRegisteredGuests(event.id),
    viewer.userId
      ? findActiveRegistrationForUserOnEvent(viewer.userId, event.id)
      : Promise.resolve(null),
    resolveEventMediaSrc(event.coverMediaId),
    loadEventsModuleSettings(),
    viewerMayEditEvent(event, viewer),
  ])
  const registrantDesk = mayEditEvent
    ? await loadPublicRegistrantDesk(event, viewer)
    : null
  const relatedVisible = await filterDiscoverableEvents(relatedRows, viewer)
  const relatedById = new Map(relatedVisible.map((r) => [r.id, r] as const))
  const relatedEvents = relatedEventLinksFromRecords(
    event.relatedEventIds,
    relatedById,
    (rel) =>
      withLocalePrefix(`/events/${encodeURIComponent(eventPublicPathKey(rel))}`, locale),
  )

  const session = viewer.userId ? await getAppSession() : null
  let signupName = ''
  let signupEmail = ''
  let signupPhone = ''
  if (viewer.userId) {
    const [userRow] = await db
      .select({ email: sfUsers.email, name: sfUsers.name })
      .from(sfUsers)
      .where(eq(sfUsers.id, viewer.userId))
      .limit(1)
    const contact = await getOwnProfileContact(viewer.userId)
    signupName =
      (contact?.displayName || '').trim() ||
      (userRow?.name || '').trim() ||
      (session?.user?.name || '').trim()
    signupEmail = (userRow?.email || session?.user?.email || '').trim()
    signupPhone = (contact?.phone || '').trim()
  }
  const signupMode = formsOn
    ? await inspectEventRegistrationSignup({
        eventId: event.id,
        termsUrl: event.termsUrl,
        signedIn: Boolean(viewer.userId),
        name: signupName,
        email: signupEmail,
        phone: signupPhone,
      })
    : {
        silent: false,
        hasExtraFields: true,
        hasTiers: ticketTiers.length > 0,
        definitionId: '',
      }

  const signupStatus = signupStatusFromRegistrationStatus(myReg?.status)
  const selfCancelOpen = isEventSelfCancelOpen(event).open
  const switchOpen = isEventSwitchOpen(event).open
  const canSwitchTier = Boolean(myReg)

  const venueMap =
    venue?.latitude != null && venue?.longitude != null ? (
      <EventVenueMap
        latitude={venue.latitude}
        longitude={venue.longitude}
        label={venue.name}
        heading=""
      />
    ) : null

  return (
    <div className="cms-page sf-events-page">
      {justCancelled ? (
        <p className="sf-event-ticket-types-feedback" role="status">
          Registration cancelled.
        </p>
      ) : null}
      <EventDetail
        event={event}
        venueName={venue?.name}
        venueAddress={venue?.address}
        categoryTitle={categoryLink?.title}
        categoryHref={categoryLink?.href}
        location={{
          name: venue?.name,
          address: venue?.address,
          latitude: venue?.latitude ?? null,
          longitude: venue?.longitude ?? null,
          map: venueMap,
        }}
        organizers={organizers}
        speakers={speakers}
        sponsors={sponsors}
        relatedEvents={relatedEvents}
        ticketTiers={ticketTiers}
        listHref={withLocalePrefix('/events', locale)}
        occupied={occupied}
        signupStatus={signupStatus}
        coverSrc={coverSrc}
        tierCapacityDisplay={moduleSettings.settings.tierCapacityDisplay}
        eventPath={eventPath}
        loginPath={withLocalePrefix('/login', locale)}
        activeTierId={myReg?.ticketTierId || ''}
        selfCancelOpen={selfCancelOpen}
        switchOpen={switchOpen}
        canSwitchTier={canSwitchTier}
        manageHref={myReg ? manageHref : ''}
        registrationId={myReg?.id || ''}
        signedIn={Boolean(viewer.userId)}
        silentRegister={signupMode.silent}
      />
      <EventLiveMap eventId={event.id} />
      {registrantDesk ? (
        <EventRegistrantDesk
          eventId={registrantDesk.eventId}
          rows={registrantDesk.rows}
          tiers={registrantDesk.tiers}
        />
      ) : null}
      {formsOn && !myReg && (openRegister || preferredTierId) && !signupMode.silent ? (
        <EventRegistrationDialog openInitially>
          <EventRegistrationForm event={event} preferredTierId={preferredTierId} />
        </EventRegistrationDialog>
      ) : null}
      <EventHostConversation eventId={event.id} hostPath={eventPath} />
    </div>
  )
}
