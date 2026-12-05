import type { Metadata } from 'next'
import { setRequestLocale } from 'next-intl/server'
import { notFound, redirect } from 'next/navigation'
import React from 'react'

import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { loadMyRequestsPage } from './load-my-requests'
import { MyRequestsView } from './my-requests-view'

type Args = { params: Promise<{ locale: string }> }

export const metadata: Metadata = {
  title: 'Requests',
  robots: { index: false, follow: false },
}

/** Signed-in My requests. Pack off → not found. Signed out → login. */
export default async function AccountRequestsPage({ params }: Args) {
  const { locale: localeParam } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.support)) notFound()

  const session = await getAppSession()
  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!userId) {
    redirect(`/login?next=${encodeURIComponent('/account/requests')}`)
  }

  const data = await loadMyRequestsPage(userId)

  return (
    <div className="sf-support-requests">
      <h1>Requests</h1>
      <p className="lede">Open a request, and see the ones you opened.</p>
      <MyRequestsView tickets={data.tickets} openableKinds={data.openableKinds} />
    </div>
  )
}
