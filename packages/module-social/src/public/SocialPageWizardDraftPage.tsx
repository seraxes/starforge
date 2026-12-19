import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound, redirect } from 'next/navigation'
import React from 'react'

import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { withLocalePrefix } from '@/core/i18n/path'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'
import { DEFAULT_IMAGE_FRAME, normalizeImageFrame } from '@/modules/media/api.server'

import { readEntityCoverFrame } from '../groups'
import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { findPage } from '../pages-store'
import { loadSocialModuleSettings } from '../settings'
import { viewerMayModerateSocialContent } from '../staff-grant'
import {
  PAGE_WIZARD_INITIAL,
  PAGE_WIZARD_STEP_IDS,
  isPageWizardStepId,
  type PageWizardValues,
} from '../wizard/page-step-schemas'
import { pageWizardDraftHref } from '../wizard/paths'
import { PageWizardClient } from './PageWizardClient'

type Args = {
  params: Promise<{ locale: string; id: string; step: string }>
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
    title: t('pageWizardDraftTitle'),
    description: t('pageWizardDraftDescription', { siteName }),
  }
}

function draftInitialValues(page: {
  categoryId: string | null
  name: string
  description: string
  email: string
  telephone: string
  website: string
  whatsapp: string
  tiktok: string
  instagram: string
  avatarMediaId: string | null
  coverMediaId: string | null
  extensions: Record<string, unknown>
}): Partial<PageWizardValues> {
  const coverFrame = readEntityCoverFrame(page.extensions)
  const avatarRaw = page.extensions?.avatarFrame
  return {
    ...PAGE_WIZARD_INITIAL,
    categoryId: page.categoryId ?? '',
    name: page.name,
    description: page.description,
    email: page.email ?? '',
    telephone: page.telephone ?? '',
    website: page.website ?? '',
    whatsapp: page.whatsapp ?? '',
    tiktok: page.tiktok ?? '',
    instagram: page.instagram ?? '',
    avatarMediaId: page.avatarMediaId ?? '',
    coverMediaId: page.coverMediaId ?? '',
    avatarFrame: normalizeImageFrame(avatarRaw),
    coverFrame: normalizeImageFrame(coverFrame ?? DEFAULT_IMAGE_FRAME),
  }
}

/**
 * `/feed/pages/d/[id]/[step]` — resume a page draft.
 * Owner or Social staff only (same gate as slice 3 draft URL law).
 */
export default async function SocialPageWizardDraftPage({ params }: Args) {
  const { locale: localeParam, id: idParam, step: stepParam } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const draftId = (idParam ?? '').trim()
  if (!draftId) notFound()

  const [settings, session] = await Promise.all([getSiteSettings(), getAppSession()])
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) notFound()

  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  const pack = await loadSocialModuleSettings()
  if (!pack.settings.allowPages) notFound()

  const stepId = (stepParam ?? '').trim()
  const nextPath = withLocalePrefix(pageWizardDraftHref(draftId, stepId || null), locale)
  redirectGuestIfSocialLockdown({
    locale,
    nextPath,
    viewerUserId: userId,
    settings: pack.settings,
  })

  if (!userId) {
    const returnPath = withLocalePrefix(
      pageWizardDraftHref(draftId, stepId || null),
      locale,
    )
    redirect(
      `${withLocalePrefix('/login', locale)}?next=${encodeURIComponent(returnPath)}`,
    )
  }

  const page = await findPage(draftId)
  if (!page || page.status !== 'draft') notFound()

  const staffOverride = await viewerMayModerateSocialContent(userId)
  if (page.ownerUserId !== userId && !staffOverride) notFound()

  const firstStep = PAGE_WIZARD_STEP_IDS[0]
  if (!stepId || !isPageWizardStepId(stepId)) {
    redirect(withLocalePrefix(pageWizardDraftHref(draftId, firstStep), locale))
  }

  return (
    <main className="sf-social-shell sf-social-wizard-page">
      <PageWizardClient
        locale={locale}
        stepId={stepId}
        draftId={draftId}
        initialValues={draftInitialValues(page)}
      />
    </main>
  )
}
