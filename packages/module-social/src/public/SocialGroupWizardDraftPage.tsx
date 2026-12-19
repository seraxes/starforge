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

import { readEntityCoverFrame, viewerMayResumeGroupDraft } from '../groups'
import {
  ensureDefaultGroupCategories,
  findGroup,
  findGroupCategory,
  listGroupCategories,
  listGroupRanks,
} from '../groups-store'
import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { loadSocialModuleSettings } from '../settings'
import { viewerMayModerateSocialContent } from '../staff-grant'
import {
  groupWizardStepIdsForCategory,
  isGroupWizardStepId,
  type GroupWizardValues,
} from '../wizard/group-step-schemas'
import { groupWizardDraftHref } from '../wizard/paths'
import { GroupWizardClient } from './GroupWizardClient'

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
    title: t('groupWizardDraftTitle'),
    description: t('groupWizardDraftDescription', { siteName }),
  }
}

function draftInitialValues(group: {
  categoryId: string
  name: string
  description: string
  coverMediaId: string | null
  visibility: string
  extensions: Record<string, unknown>
}): Partial<GroupWizardValues> {
  const coverFrame = readEntityCoverFrame(group.extensions)
  return {
    categoryId: group.categoryId ?? '',
    name: group.name,
    description: group.description,
    coverMediaId: group.coverMediaId ?? '',
    visibility: group.visibility,
    coverFrame: normalizeImageFrame(coverFrame ?? DEFAULT_IMAGE_FRAME),
  }
}

/**
 * `/feed/groups/d/[id]/[step]` — resume a group draft.
 * Owner or Social staff only. Steps are built from the stored category
 * before the client hydrates.
 */
export default async function SocialGroupWizardDraftPage({ params }: Args) {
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
  if (!pack.settings.allowGroups) notFound()

  const stepId = (stepParam ?? '').trim()
  const nextPath = withLocalePrefix(groupWizardDraftHref(draftId, stepId || null), locale)
  redirectGuestIfSocialLockdown({
    locale,
    nextPath,
    viewerUserId: userId,
    settings: pack.settings,
  })

  if (!userId) {
    const returnPath = withLocalePrefix(
      groupWizardDraftHref(draftId, stepId || null),
      locale,
    )
    redirect(
      `${withLocalePrefix('/login', locale)}?next=${encodeURIComponent(returnPath)}`,
    )
  }

  const group = await findGroup(draftId)
  if (!group || group.status !== 'draft') notFound()

  const staffOverride = await viewerMayModerateSocialContent(userId)
  if (!viewerMayResumeGroupDraft(group, userId, staffOverride)) notFound()

  await ensureDefaultGroupCategories()
  const [categories, category, ranks] = await Promise.all([
    listGroupCategories(),
    findGroupCategory(group.categoryId),
    listGroupRanks(group.id),
  ])
  // Build the step list from the stored category before hydrating.
  const stepIds = groupWizardStepIdsForCategory(category?.kind ?? null)
  const firstStep = stepIds[0] ?? 'category'
  if (!stepId || !isGroupWizardStepId(stepId) || !stepIds.includes(stepId)) {
    redirect(withLocalePrefix(groupWizardDraftHref(draftId, firstStep), locale))
  }

  return (
    <main className="sf-social-shell sf-social-wizard-page">
      <GroupWizardClient
        locale={locale}
        stepId={stepId}
        draftId={draftId}
        initialValues={{
          ...draftInitialValues(group),
          ranks: ranks.map((rank) => ({
            id: rank.id,
            name: rank.name,
            seedId: rank.seedId,
            canSetRank: rank.canSetRank,
            assignableRankIds: rank.assignableRankIds,
            canRecruit: rank.canRecruit,
            canRemoveMember: rank.canRemoveMember,
            canAnnounce: rank.canAnnounce,
            canSetSticky: rank.canSetSticky,
            canModerateGroup: rank.canModerateGroup,
            canCreateAlbums: rank.canCreateAlbums,
            canManageDocuments: rank.canManageDocuments,
            canManageCalendar: rank.canManageCalendar,
          })),
        }}
        categories={categories}
        defaultVisibility={pack.settings.defaultGroupJoinRule}
      />
    </main>
  )
}
