import type { Metadata } from 'next'
import Link from 'next/link'
import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import {
  PUBLIC_EVENTS_VENUES_NEW_PATH,
  PUBLIC_EVENTS_VENUES_PATH,
} from '../public-manage'
import { publicManageHref } from './manage-load'
import { PublicVenueForm } from './PublicVenueForm'
import { loadPublicVenueFormChrome } from './venue-load'

export const metadata: Metadata = {
  title: 'Add field or avenue',
  robots: { index: false, follow: false },
}

type Args = { params: Promise<{ locale: string }> }

export default async function AccountEventsVenuesNewPage({ params }: Args) {
  const { locale: localeParam } = await params
  const { ctx, groups, mapsEnabled, mapClientConfig } =
    await loadPublicVenueFormChrome(localeParam, PUBLIC_EVENTS_VENUES_NEW_PATH)
  setRequestLocale(ctx.locale)
  if (!ctx.canManagePlaces) notFound()

  const listHref = publicManageHref(ctx.locale, PUBLIC_EVENTS_VENUES_PATH)

  return (
    <article className="cms-page sf-events-manage-page">
      <header className="cms-page-header">
        <h1>Add field or avenue</h1>
      </header>
      <p className="lede">
        Name, kind, address, description, cover, gallery, and a map pin.
      </p>
      <p className="settings-hint">
        <Link href={listHref}>← Fields and avenues</Link>
      </p>
      <PublicVenueForm
        mode="create"
        locale={ctx.locale}
        groups={groups}
        mapsEnabled={mapsEnabled}
        mapClientConfig={mapClientConfig}
        richEditorEnabled={ctx.richEditorEnabled}
        listHref={listHref}
        libraryOwnerUserId={ctx.viewer.userId || ''}
      />
    </article>
  )
}
