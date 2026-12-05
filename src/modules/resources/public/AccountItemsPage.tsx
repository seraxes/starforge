import type { Metadata } from 'next'
import { setRequestLocale } from 'next-intl/server'
import { notFound, redirect } from 'next/navigation'
import React from 'react'

import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { loadMyItemsPage } from './load-my-items'
import { MyItemsView } from './my-items-view'

type Args = { params: Promise<{ locale: string }> }

export const metadata: Metadata = {
  title: 'My items',
  robots: { index: false, follow: false },
}

/** Signed-in My items. Pack off → not found. Signed out → login. */
export default async function AccountItemsPage({ params }: Args) {
  const { locale: localeParam } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.resources)) notFound()

  const session = await getAppSession()
  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!userId) {
    redirect(`/login?next=${encodeURIComponent('/account/items')}`)
  }

  const data = await loadMyItemsPage(userId)

  return (
    <div className="sf-account-page">
      <h1>My items</h1>
      <p className="lede">Items currently held by you.</p>
      <MyItemsView items={data.items} />
    </div>
  )
}
