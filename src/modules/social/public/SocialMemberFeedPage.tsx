import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import { getAccessViewer } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { withLocalePrefix } from '@/core/i18n/path'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'
import {
  getPersonaByHandle,
  getPersonas,
} from '@/modules/profiles/api.server'

import { listMemberFeedPosts } from '../feed-store'
import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { memberPageShowsProfile } from '../member-profile'
import { isReservedFeedHandle, memberFeedHref } from '../posts'
import { socialPublicNavFlags } from '../pack-settings'
import { loadSocialModuleSettings } from '../settings'
import { FeedPostList } from './FeedPostList'
import { FeedTabs } from './FeedTabs'
import { SocialMemberProfileBlock } from './SocialMemberProfileBlock'

type Args = {
  params: Promise<{ locale: string; handle: string }>
  /** When true, only reserved handles resolve (route `/feed/u/[handle]`). */
  reservedOnly?: boolean
}

async function loadMember(
  handleRaw: string,
  viewer: Awaited<ReturnType<typeof getAccessViewer>>,
  reservedOnly: boolean,
) {
  const handle = decodeURIComponent(handleRaw).trim()
  if (!handle) return null
  if (reservedOnly && !isReservedFeedHandle(handle)) return null
  if (!reservedOnly && isReservedFeedHandle(handle)) return null
  return getPersonaByHandle(handle, viewer)
}

export async function generateMetadata({
  params,
  reservedOnly = false,
}: Args): Promise<Metadata> {
  const { locale: localeParam, handle } = await params
  const [settings, chrome, viewer] = await Promise.all([
    getSiteSettings(),
    getSiteChrome(),
    getAccessViewer(),
  ])
  const siteName = chrome.siteName || settings.siteName
  const notFoundMeta = { title: `Not found — ${siteName}` }

  if (!isValidLocaleCode(localeParam)) return notFoundMeta
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) return notFoundMeta

  const found = await loadMember(handle, viewer, reservedOnly)
  if (!found) return notFoundMeta
  return {
    title: found.persona.displayName,
    description: found.persona.headline || `${found.persona.displayName} on ${siteName}`,
  }
}

/** Member wall under `/feed/[handle]` or `/feed/u/[handle]` for reserved words. */
export default async function SocialMemberFeedPage({
  params,
  reservedOnly = false,
}: Args) {
  const { locale: localeParam, handle: handleRaw } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) notFound()

  const session = await getAppSession()
  const sessionUserId = session?.user?.id ? String(session.user.id).trim() : ''
  const pack = await loadSocialModuleSettings()
  const handle = decodeURIComponent(handleRaw).trim()
  const nextPath = withLocalePrefix(memberFeedHref(handle), locale)
  redirectGuestIfSocialLockdown({
    locale,
    nextPath,
    viewerUserId: sessionUserId,
    settings: pack.settings,
  })

  const viewer = await getAccessViewer()
  const found = await loadMember(handle, viewer, reservedOnly)
  if (!found) notFound()

  const viewerId = viewer.userId?.trim() || null
  const ownerUserId = found.persona.userId
  const posts = await listMemberFeedPosts(viewerId, ownerUserId)
  const personas = await getPersonas(
    posts.map((p) => p.authorUserId),
    viewer,
  )
  const items = posts.map((post) => ({
    post,
    author: personas.get(post.authorUserId) ?? null,
  }))

  const t = await getTranslations('product:social')
  const tabFlags = socialPublicNavFlags(pack.settings)
  const showProfile = memberPageShowsProfile(pack.settings)

  return (
    <div className="sf-social-feed-page sf-social-member-page">
      <FeedTabs locale={locale} active="feed" {...tabFlags} />
      <div className="sf-social-feed-column">
        {showProfile ? (
          <SocialMemberProfileBlock
            locale={locale}
            persona={found.persona}
            memberSince={found.createdAt}
            viewer={viewer}
            sessionUserId={sessionUserId}
          />
        ) : null}
        <section
          id="sf-member-stream"
          className="sf-social-member-wall"
          aria-label="Posts"
        >
          <h2 className="sf-social-section-heading">Posts</h2>
          <FeedPostList
            items={items}
            locale={locale}
            emptyMessage={t('emptyNoVisiblePosts')}
            showShare
          />
        </section>
      </div>
    </div>
  )
}
