import type { Metadata } from 'next'
import Link from 'next/link'
import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import { countRegistrationStatsForEvents } from '../registrations'
import { findVenueById } from '../store'
import { publicAccountMediaHref } from '@/modules/media/api'

import {
  PUBLIC_EVENTS_BOOKS_PATH,
  PUBLIC_EVENTS_MANAGE_PATH,
  PUBLIC_EVENTS_NEW_PATH,
  PUBLIC_EVENTS_TEAM_PATH,
  PUBLIC_EVENTS_VENUES_PATH,
  publicEventsManageEditPath,
} from '../public-manage'
import { formatEventWhen } from './format'
import {
  loadManageableEvents,
  loadPublicManageContext,
  publicManageHref,
  viewerMayAssignStandingManagers,
} from './manage-load'

export const metadata: Metadata = {
  title: 'Manage events',
  robots: { index: false, follow: false },
}

type Args = { params: Promise<{ locale: string }> }

export default async function AccountEventsManagePage({ params }: Args) {
  const { locale: localeParam } = await params
  const ctx = await loadPublicManageContext(localeParam, PUBLIC_EVENTS_MANAGE_PATH)
  setRequestLocale(ctx.locale)
  if (!ctx.mayOpen) notFound()

  const events = await loadManageableEvents()
  const stats = await countRegistrationStatsForEvents(events.map((event) => event.id))
  const rows = await Promise.all(
    events.map(async (event) => {
      const venue = event.venueId ? await findVenueById(event.venueId) : null
      const counts = stats.get(event.id)
      return {
        id: event.id,
        title: event.title,
        when: event.startsAt
          ? formatEventWhen(event.startsAt, event.endsAt, event.timezone)
          : '',
        venueName: venue?.name || '—',
        registrants: counts?.registered ?? 0,
        status: event.status,
        editHref: publicManageHref(ctx.locale, publicEventsManageEditPath(event.id)),
      }
    }),
  )

  const mayAssign = await viewerMayAssignStandingManagers(
    ctx.viewer,
    ctx.viewer.userId || '',
  )

  return (
    <article className="cms-page sf-events-manage-page">
      <header className="cms-page-header">
        <h1>Manage events</h1>
      </header>
      <p className="lede">
        Create and edit events you organize. Attendee signups stay on My events.
      </p>
      <nav className="sf-events-manage-nav" aria-label="Event manage">
        <Link href={publicManageHref(ctx.locale, '/account/events')}>My events</Link>
        {ctx.canCreate ? (
          <Link
            href={publicManageHref(ctx.locale, PUBLIC_EVENTS_NEW_PATH)}
            className="sf-public-btn sf-public-btn-primary"
          >
            New event
          </Link>
        ) : null}
        {mayAssign ? (
          <Link href={publicManageHref(ctx.locale, PUBLIC_EVENTS_TEAM_PATH)}>
            Team
          </Link>
        ) : null}
        {ctx.canManagePlaces ? (
          <Link href={publicManageHref(ctx.locale, PUBLIC_EVENTS_VENUES_PATH)}>
            Fields and avenues
          </Link>
        ) : null}
        {ctx.canCreate ? (
          <Link href={publicManageHref(ctx.locale, PUBLIC_EVENTS_BOOKS_PATH)}>
            Membership books
          </Link>
        ) : null}
        <Link
          href={publicManageHref(
            ctx.locale,
            publicAccountMediaHref(
              ctx.hasEventsManage || ctx.isStaff
                ? ctx.viewer.userId || ''
                : ctx.managedOrganizerIds[0] || ctx.viewer.userId || '',
            ),
          )}
        >
          Media
        </Link>
      </nav>
      {rows.length === 0 ? (
        <p className="settings-hint">You have no events to manage yet.</p>
      ) : (
        <div className="sf-events-manage-table-wrap">
          <table className="sf-events-manage-table">
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Date</th>
                <th scope="col">Venue</th>
                <th scope="col">Registrants</th>
                <th scope="col">Status</th>
                <th scope="col">Edit</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link href={row.editHref}>{row.title}</Link>
                  </td>
                  <td>{row.when || '—'}</td>
                  <td>{row.venueName}</td>
                  <td>{row.registrants}</td>
                  <td>{row.status}</td>
                  <td>
                    <Link href={row.editHref} className="sf-public-btn sf-public-btn-ghost">
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  )
}
