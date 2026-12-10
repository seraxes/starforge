import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound, redirect } from 'next/navigation'
import React from 'react'

import { requireAdminArea } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { withLocalePrefix } from '@/core/i18n/path'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'

import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { actorMayCreateSocialEntity } from '../pack-settings'
import { loadSocialModuleSettings } from '../settings'
import { PAGE_WIZARD_STEP_IDS, isPageWizardStepId } from '../wizard/page-step-schemas'
import { pageWizardNewHref } from '../wizard/paths'
import { PageWizardClient } from './PageWizardClient'

type Args = {
  params: Promise<{ locale: string; step?: string }>
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { locale: localeParam } = await params
  const [settings, chrome, t] = await Promise.all([
    getSiteSettings(),
    getSiteChrome(),
    getTranslations('product:social'),
  ])
  const siteName = chrome.siteName || settings.siteName
  if (!isValidLocaleCode(localeParam) || !isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { title: `Not found — ${siteName}` }
  }
  return {
    title: t('pageWizardNewTitle'),
    description: t('pageWizardNewDescription', { siteName }),
  }
}

/** `/feed/pages/new` and `/feed/pages/new/[step]` — page create wizard. */
export default async function SocialPageWizardNewPage({ params }: Args) {
  const { locale: localeParam, step: stepParam } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const [settings, session] = await Promise.all([getSiteSettings(), getAppSession()])
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) notFound()

  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  const pack = await loadSocialModuleSettings()
  if (!pack.settings.allowPages) notFound()

  const nextPath = withLocalePrefix(pageWizardNewHref(stepParam ?? null), locale)
  redirectGuestIfSocialLockdown({
    locale,
    nextPath,
    viewerUserId: userId,
    settings: pack.settings,
  })

  if (!userId) {
    const returnPath = withLocalePrefix(pageWizardNewHref(stepParam ?? null), locale)
    redirect(
      `${withLocalePrefix('/login', locale)}?next=${encodeURIComponent(returnPath)}`,
    )
  }

  const staff = await requireAdminArea('admin.social', 'manage')
  const canCreate = actorMayCreateSocialEntity(
    pack.settings.pageWhoCanCreate,
    Boolean(staff?.user?.id),
  )
  if (!canCreate) notFound()

  const stepId = (stepParam ?? '').trim()
  const firstStep = PAGE_WIZARD_STEP_IDS[0]
  if (!stepId || !isPageWizardStepId(stepId)) {
    redirect(withLocalePrefix(pageWizardNewHref(firstStep), locale))
  }

  return (
    <main className="sf-social-shell sf-social-wizard-page">
      <PageWizardClient locale={locale} stepId={stepId} draftId={null} />
    </main>
  )
}
