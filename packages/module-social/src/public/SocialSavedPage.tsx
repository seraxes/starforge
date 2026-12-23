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
import { getPersonas } from '@/modules/profiles/api.server'

import { feedOlderHref, readFeedCursor } from '../feed'
import { listSavedFeedPage } from '../mentions-tags-saves-store'
import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { socialPublicNavFlags } from '../pack-settings'
import { loadSocialModuleSettings } from '../settings'
import { FeedOlderLink } from './FeedOlderLink'
import { FeedPostList } from './FeedPostList'
import { FeedTabs } from './FeedTabs'
import { socialGuestAuthHrefs } from './social-guest-ctas'
import { SocialGuestGate } from './SocialGuestGate'

type Args = {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ before?: string; beforeId?: string }>
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { locale: localeParam } = await params
  const [settings, chrome] = await Promise.all([getSiteSettings(), getSiteChrome()])
  const siteName = chrome.siteName || settings.siteName

  if (!isValidLocaleCode(localeParam)) {
    return { title: `Not found — ${siteName}` }
  }
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { title: `Not found — ${siteName}` }
  }

  return {
    title: 'Saved',
    description: `Posts you saved on ${siteName}.`,
  }
}

/** Saved posts — `/[locale]/feed/saved`. Each row still passes canViewPost. */
export default async function SocialSavedPage({ params, searchParams }: Args) {
  const [{ locale: localeParam }, query] = await Promise.all([params, searchParams])
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const [settings, session, viewer] = await Promise.all([
    getSiteSettings(),
    getAppSession(),
    getAccessViewer(),
  ])
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) notFound()

  const pack = await loadSocialModuleSettings()
  const tabFlags = socialPublicNavFlags(pack.settings)

  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  const nextPath = withLocalePrefix('/feed/saved', locale)
  redirectGuestIfSocialLockdown({
    locale,
    nextPath,
    viewerUserId: userId,
    settings: pack.settings,
  })
  const { loginHref, registerHref } = socialGuestAuthHrefs({
    locale,
    nextPath,
    siteSettings: settings,
    packSettings: pack.settings,
  })

  if (!userId) {
    return (
      <div className="sf-social-feed-page">
        <FeedTabs locale={locale} active="saved" {...tabFlags} />
        <SocialGuestGate
          loginHref={loginHref}
          registerHref={registerHref}
          copyKey="guestSignInSaved"
        />
      </div>
    )
  }

  const pageSize = pack.settings.feedPageSize
  const feedCursor = readFeedCursor(query.before, query.beforeId)
  const [savedPage, t] = await Promise.all([
    listSavedFeedPage(userId, { limit: pageSize, cursor: feedCursor }),
    getTranslations('product:social'),
  ])
  const posts = savedPage.posts
  const personas = await getPersonas(
    posts.map((p) => p.authorUserId),
    viewer,
  )
  const items = posts.map((post) => ({
    post,
    author: personas.get(post.authorUserId) ?? null,
  }))
  const olderHref = feedOlderHref(
    nextPath,
    savedPage.nextCursor ?? undefined,
    pageSize,
    posts.length,
  )

  return (
    <div className="sf-social-feed-page">
      <FeedTabs locale={locale} active="saved" {...tabFlags} />
      <div className="sf-social-feed-column">
        <FeedPostList
          items={items}
          locale={locale}
          emptyMessage={t('emptyNoSavedPosts')}
          showShare={pack.settings.allowShare}
          showSave
          savedPostIds={new Set(posts.map((p) => p.id))}
        />
        {olderHref ? <FeedOlderLink href={olderHref} label={t('feedOlderPosts')} /> : null}
      </div>
    </div>
  )
}
