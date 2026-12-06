import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound, redirect } from 'next/navigation'
import React from 'react'

import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { getEnabledPublicLocaleEntries } from '@/core/i18n/enabled'
import { withLocalePrefix } from '@/core/i18n/path'
import { getMapProvider } from '@/core/maps'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { saveOwnProfileAction } from '../actions'
import { ProfileEditor } from '../components/ProfileEditor'
import { buildEditorModel } from '../form'
import { AccountNav } from './AccountNav'
import { loadProfilesModuleSettings } from '../settings.server'
import { ensureProfile } from '../store'

type Args = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { locale: localeParam } = await params
  const locale = isValidLocaleCode(localeParam) ? localeParam : 'en'
  const t = await getTranslations({ locale, namespace: 'product:profiles' })
  return {
    title: t('yourProfile'),
    robots: { index: false, follow: false },
  }
}

/** Member self-service profile editor (product:profiles). */
export default async function AccountProfilePage({ params }: Args) {
  const { locale: localeParam } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const [settings, session, t] = await Promise.all([
    getSiteSettings(),
    getAppSession(),
    getTranslations('product:profiles'),
  ])
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.profiles)) notFound()
  if (!session?.user) {
    redirect(`/login?next=${encodeURIComponent('/account/profile')}`)
  }

  const user = session.user as { id: string; email: string }
  const mapsEnabled = isCatalogModuleEnabled(settings, MODULE_IDS.maps)
  const [record, loaded, locales, mapClientConfig] = await Promise.all([
    ensureProfile(user.id),
    loadProfilesModuleSettings(),
    getEnabledPublicLocaleEntries(),
    mapsEnabled ? getMapProvider().then((p) => p.clientConfig()) : Promise.resolve(null),
  ])
  if (!record) notFound()

  const model = buildEditorModel({
    record,
    email: user.email,
    settings: loaded.settings,
    formConfig: loaded.formConfig,
    locales,
    actor: 'self',
  })

  return (
    <article className="cms-page sf-profile-page">
      <header className="cms-page-header">
        <h1>{t('yourProfile')}</h1>
      </header>
      <AccountNav
        active="profile"
        locale={locale}
        handle={record.handle}
        showEvents={isCatalogModuleEnabled(settings, MODULE_IDS.events)}
        showSubscriptions={isCatalogModuleEnabled(settings, MODULE_IDS.subscriptions)}
      />
      <p className="lede">{t('accountLede')}</p>
      <ProfileEditor
        model={model}
        action={saveOwnProfileAction}
        chrome="public"
        imagePicker="member"
        cancelHref={withLocalePrefix(`/u/${record.handle}`, locale)}
        mapClientConfig={mapClientConfig}
        locale={locale}
        viewHrefPrefix={`${withLocalePrefix('/u/', locale).replace(/\/$/, '')}/`}
      />
    </article>
  )
}
