import type { Metadata } from 'next'
import Link from 'next/link'
import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import { getPersonas } from '@/modules/profiles/api.server'

import {
  PUBLIC_EVENTS_MANAGE_PATH,
  PUBLIC_EVENTS_TEAM_PATH,
} from '../public-manage'
import { EventTeamForm } from './EventTeamForm'
import {
  listStandingManagerIds,
  loadPublicManageContext,
  publicManageHref,
  viewerMayAssignStandingManagers,
} from './manage-load'

export const metadata: Metadata = {
  title: 'Event team',
  robots: { index: false, follow: false },
}

type Args = { params: Promise<{ locale: string }> }

export default async function AccountEventsManageTeamPage({ params }: Args) {
  const { locale: localeParam } = await params
  const ctx = await loadPublicManageContext(localeParam, PUBLIC_EVENTS_TEAM_PATH)
  setRequestLocale(ctx.locale)

  const organizerUserId = (ctx.viewer.userId || '').trim()
  if (!(await viewerMayAssignStandingManagers(ctx.viewer, organizerUserId))) {
    notFound()
  }

  const managerIds = await listStandingManagerIds(organizerUserId)
  const personas = await getPersonas(managerIds, ctx.viewer)
  const managers = managerIds.map((userId) => {
    const persona = personas.get(userId)
    return {
      userId,
      handle: persona?.handle || '',
      displayName: persona?.displayName || userId,
    }
  })

  const manageHref = publicManageHref(ctx.locale, PUBLIC_EVENTS_MANAGE_PATH)

  return (
    <article className="cms-page sf-events-manage-page">
      <header className="cms-page-header">
        <h1>Event team</h1>
      </header>
      <p className="lede">
        Assign standing managers. One assignment covers every event you organize.
        Managers may edit those events. They do not assign other managers.
      </p>
      <p className="settings-hint">
        <Link href={manageHref}>← Manage events</Link>
      </p>
      <EventTeamForm managers={managers} />
    </article>
  )
}
