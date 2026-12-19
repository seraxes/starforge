import type { Metadata } from 'next'
import Link from 'next/link'
import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import {
  PUBLIC_EVENTS_MANAGE_PATH,
  PUBLIC_EVENTS_NEW_PATH,
  PUBLIC_EVENTS_VENUES_NEW_PATH,
} from '../public-manage'
import { EventBasicForm } from './EventBasicForm'
import {
  loadPublicManageContext,
  loadPublicManageFormOptions,
  publicManageHref,
} from './manage-load'

export const metadata: Metadata = {
  title: 'New event',
  robots: { index: false, follow: false },
}

type Args = { params: Promise<{ locale: string }> }

export default async function AccountEventsNewPage({ params }: Args) {
  const { locale: localeParam } = await params
  const ctx = await loadPublicManageContext(localeParam, PUBLIC_EVENTS_NEW_PATH)
  setRequestLocale(ctx.locale)
  if (!ctx.canCreate) notFound()

  const options = await loadPublicManageFormOptions({
    isStaff: ctx.isStaff,
    organizerUserId: ctx.viewer.userId || '',
  })
  const manageHref = publicManageHref(ctx.locale, PUBLIC_EVENTS_MANAGE_PATH)

  return (
    <article className="cms-page sf-events-manage-page">
      <header className="cms-page-header">
        <h1>New event</h1>
      </header>
      <p className="lede">
        Title, dates, and place stay open. Extra sections start collapsed. A new event
        starts as a draft until you publish.
      </p>
      <p className="settings-hint">
        <Link href={manageHref}>← Manage events</Link>
      </p>
      <EventBasicForm
        mode="create"
        locale={ctx.locale}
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
        libraryOwnerUserId={ctx.viewer.userId || ''}
        addPlaceHref={
          ctx.canManagePlaces
            ? publicManageHref(ctx.locale, PUBLIC_EVENTS_VENUES_NEW_PATH)
            : undefined
        }
      />
    </article>
  )
}
