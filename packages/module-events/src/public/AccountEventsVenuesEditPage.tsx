import type { Metadata } from 'next'
import Link from 'next/link'
import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import { viewerMayManageVenue } from '../edit-access-server'
import {
  PUBLIC_EVENTS_VENUES_PATH,
  publicEventsVenueEditPath,
} from '../public-manage'
import { findVenueById } from '../store'
import { isOrganizerPlaceKind } from '../types'
import { publicManageHref } from './manage-load'
import { PublicVenueForm } from './PublicVenueForm'
import { loadPublicVenueFormChrome } from './venue-load'

export const metadata: Metadata = {
  title: 'Edit field or avenue',
  robots: { index: false, follow: false },
}

type Args = { params: Promise<{ locale: string; venueId: string }> }

export default async function AccountEventsVenuesEditPage({ params }: Args) {
  const { locale: localeParam, venueId } = await params
  const id = (venueId || '').trim()
  const { ctx, groups, mapsEnabled, mapClientConfig } =
    await loadPublicVenueFormChrome(localeParam, publicEventsVenueEditPath(id))
  setRequestLocale(ctx.locale)
  if (!id) notFound()
  if (!ctx.canManagePlaces) notFound()

  const venue = await findVenueById(id)
  if (!venue) notFound()
  if (!isOrganizerPlaceKind(venue.kind)) notFound()
  if (!(await viewerMayManageVenue(venue, ctx.viewer))) notFound()

  const listHref = publicManageHref(ctx.locale, PUBLIC_EVENTS_VENUES_PATH)

  return (
    <article className="cms-page sf-events-manage-page">
      <header className="cms-page-header">
        <h1>{venue.name}</h1>
      </header>
      <p className="lede">
        Same place fields as staff venues, on the public path.
      </p>
      <p className="settings-hint">
        <Link href={listHref}>← Fields and avenues</Link>
      </p>
      <PublicVenueForm
        key={venue.updatedAt.toISOString()}
        mode="edit"
        locale={ctx.locale}
        row={{
          id: venue.id,
          name: venue.name,
          kind: venue.kind,
          address: venue.address,
          description: venue.description,
          latitude: venue.latitude,
          longitude: venue.longitude,
          coverMediaId: venue.coverMediaId,
          galleryMediaIds: venue.galleryMediaIds,
          accessTags: venue.accessTags,
        }}
        groups={groups}
        mapsEnabled={mapsEnabled}
        mapClientConfig={mapClientConfig}
        richEditorEnabled={ctx.richEditorEnabled}
        listHref={listHref}
        libraryOwnerUserId={venue.ownerUserId || ctx.viewer.userId || ''}
      />
    </article>
  )
}
