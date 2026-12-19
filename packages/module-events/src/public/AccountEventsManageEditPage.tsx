import type { Metadata } from 'next'
import Link from 'next/link'
import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import { viewerMayEditEvent } from '../edit-access-server'
import {
  PUBLIC_EVENTS_MANAGE_PATH,
  PUBLIC_EVENTS_VENUES_NEW_PATH,
  publicEventsManageEditPath,
} from '../public-manage'
import { findEventById, findVenueById } from '../store'
import { EventBasicForm } from './EventBasicForm'
import {
  loadPublicEventSeriesMeta,
  loadPublicEventTiers,
  loadPublicManageContext,
  loadPublicManageFormOptions,
  publicManageHref,
} from './manage-load'

export const metadata: Metadata = {
  title: 'Edit event',
  robots: { index: false, follow: false },
}

type Args = { params: Promise<{ locale: string; eventId: string }> }

export default async function AccountEventsManageEditPage({ params }: Args) {
  const { locale: localeParam, eventId } = await params
  const id = (eventId || '').trim()
  const ctx = await loadPublicManageContext(
    localeParam,
    publicEventsManageEditPath(id),
  )
  setRequestLocale(ctx.locale)
  if (!id) notFound()

  const event = await findEventById(id)
  if (!event) notFound()
  if (!(await viewerMayEditEvent(event, ctx.viewer))) notFound()

  const options = await loadPublicManageFormOptions({
    isStaff: ctx.isStaff,
    organizerUserId: event.organizerUserId || ctx.viewer.userId || '',
  })
  if (event.venueId && !options.venues.some((venue) => venue.id === event.venueId)) {
    const current = await findVenueById(event.venueId)
    if (current) options.venues.push({ id: current.id, name: current.name })
  }
  if (
    event.categoryId &&
    !options.categories.some((category) => category.id === event.categoryId)
  ) {
    options.categories.push({ id: event.categoryId, label: event.categoryId })
  }
  const series = await loadPublicEventSeriesMeta(event)
  const tiers = await loadPublicEventTiers(event.id)

  const manageHref = publicManageHref(ctx.locale, PUBLIC_EVENTS_MANAGE_PATH)

  return (
    <article className="cms-page sf-events-manage-page">
      <header className="cms-page-header">
        <h1>{event.title}</h1>
      </header>
      <p className="lede">
        Basics stay open. Extra sections start collapsed. Opening a section saves those
        fields. Closed sections keep the stored values.
      </p>
      <p className="settings-hint">
        <Link href={manageHref}>← Manage events</Link>
      </p>
      <EventBasicForm
        key={event.updatedAt.toISOString()}
        mode="edit"
        locale={ctx.locale}
        row={{
          id: event.id,
          title: event.title,
          categoryId: event.categoryId,
          startsAt: event.startsAt ? event.startsAt.toISOString() : null,
          endsAt: event.endsAt ? event.endsAt.toISOString() : null,
          timezone: event.timezone,
          venueId: event.venueId,
          coverMediaId: event.coverMediaId,
          description: event.description,
          capacity: event.capacity,
          price: event.price,
          status: event.status,
          listed: event.listed,
          featured: event.featured,
          hasAccessPassword: event.hasAccessPassword,
          accessTags: event.accessTags,
          waitlistEnabled: event.waitlistEnabled,
          requireApproval: event.requireApproval,
          registrationOpensAt: event.registrationOpensAt
            ? event.registrationOpensAt.toISOString()
            : null,
          registrationClosesAt: event.registrationClosesAt
            ? event.registrationClosesAt.toISOString()
            : null,
          registrationFormId: event.registrationFormId,
          signupNote: event.signupNote,
          termsUrl: event.termsUrl,
          currency: event.currency,
          priceRules: event.priceRules,
          galleryMediaIds: event.galleryMediaIds,
          selfCancelEnabled: event.selfCancelEnabled,
          switchEnabled: event.switchEnabled,
          cancellationClosesAt: event.cancellationClosesAt
            ? event.cancellationClosesAt.toISOString()
            : null,
          selfCancelRefund: event.selfCancelRefund,
          organizerPartyIds: event.organizerPartyIds,
          speakerPartyIds: event.speakerPartyIds,
          sponsorPartyIds: event.sponsorPartyIds,
          merchantUserId: event.merchantUserId,
          seriesId: event.seriesId,
          seriesPattern: series.seriesPattern,
          seriesDateCount: series.seriesDateCount,
        }}
        venues={options.venues}
        categories={options.categories}
        groups={options.groups}
        forms={options.forms}
        parties={options.parties}
        defaultTimezone={ctx.defaultTimezone}
        richEditorEnabled={ctx.richEditorEnabled}
        aiDraftEnabled={ctx.aiDraftEnabled}
        manageHref={manageHref}
        isStaff={ctx.isStaff}
        paymentsAllowed={options.paymentsAllowed}
        merchantUserId={options.merchantUserId}
        libraryOwnerUserId={event.organizerUserId || ctx.viewer.userId || ''}
        addPlaceHref={
          ctx.canManagePlaces
            ? publicManageHref(ctx.locale, PUBLIC_EVENTS_VENUES_NEW_PATH)
            : undefined
        }
        tiers={tiers}
      />
    </article>
  )
}
