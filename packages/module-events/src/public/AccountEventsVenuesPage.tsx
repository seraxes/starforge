import type { Metadata } from 'next'
import Link from 'next/link'
import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import { publicAccountMediaHref } from '@/modules/media/api'

import {
  PUBLIC_EVENTS_MANAGE_PATH,
  PUBLIC_EVENTS_VENUES_NEW_PATH,
  PUBLIC_EVENTS_VENUES_PATH,
  publicEventsVenueEditPath,
} from '../public-manage'
import { listPlacesForVenuesDesk } from '../store'
import { venueKindLabel } from '../venue-access'
import { loadPublicManageContext, publicManageHref } from './manage-load'

export const metadata: Metadata = {
  title: 'Fields and avenues',
  robots: { index: false, follow: false },
}

type Args = { params: Promise<{ locale: string }> }

export default async function AccountEventsVenuesPage({ params }: Args) {
  const { locale: localeParam } = await params
  const ctx = await loadPublicManageContext(localeParam, PUBLIC_EVENTS_VENUES_PATH)
  setRequestLocale(ctx.locale)
  if (!ctx.canManagePlaces) notFound()

  const places = await listPlacesForVenuesDesk({
    isStaff: ctx.isStaff,
    ownerUserId: ctx.viewer.userId || '',
  })
  const manageHref = publicManageHref(ctx.locale, PUBLIC_EVENTS_MANAGE_PATH)
  const addHref = publicManageHref(ctx.locale, PUBLIC_EVENTS_VENUES_NEW_PATH)

  return (
    <article className="cms-page sf-events-manage-page">
      <header className="cms-page-header">
        <h1>Fields and avenues</h1>
      </header>
      <p className="lede">
        Add and edit places you organize. Site venues stay on the staff venues list.
      </p>
      <nav className="sf-events-manage-nav" aria-label="Fields and avenues">
        <Link href={manageHref}>Manage events</Link>
        <Link href={addHref} className="sf-public-btn sf-public-btn-primary">
          Add field or avenue
        </Link>
        <Link
          href={publicManageHref(
            ctx.locale,
            publicAccountMediaHref(ctx.viewer.userId || ''),
          )}
        >
          Media
        </Link>
      </nav>
      {places.length === 0 ? (
        <p className="settings-hint">You have no fields or avenues yet.</p>
      ) : (
        <div className="sf-events-manage-table-wrap">
          <table className="sf-events-manage-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Kind</th>
                <th scope="col">Address</th>
                <th scope="col">Edit</th>
              </tr>
            </thead>
            <tbody>
              {places.map((place) => {
                const editHref = publicManageHref(
                  ctx.locale,
                  publicEventsVenueEditPath(place.id),
                )
                return (
                  <tr key={place.id}>
                    <td>
                      <Link href={editHref}>{place.name}</Link>
                    </td>
                    <td>{venueKindLabel(place.kind)}</td>
                    <td>{place.address || '—'}</td>
                    <td>
                      <Link href={editHref} className="sf-public-btn sf-public-btn-ghost">
                        Edit
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </article>
  )
}
