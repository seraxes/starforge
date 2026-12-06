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

import { listFollowingFeedPosts } from '../follows-store'
import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { socialPublicNavFlags } from '../pack-settings'
import { loadSocialModuleSettings } from '../settings'
import { FeedPostList } from './FeedPostList'
import { FeedTabs } from './FeedTabs'
import { socialGuestAuthHrefs } from './social-guest-ctas'
import { SocialGuestGate } from './SocialGuestGate'

type Args = { params: Promise<{ locale: string }> }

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
    title: 'Following',
    description: `Public posts from people you follow on ${siteName}.`,
  }
}

/** Following tab — `/[locale]/feed/following` — public posts from followees. */
export default async function SocialFollowingPage({ params }: Args) {
  const { locale: localeParam } = await params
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
  if (!pack.settings.allowFollowingTab) notFound()
  const tabFlags = socialPublicNavFlags(pack.settings)

  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  const nextPath = withLocalePrefix('/feed/following', locale)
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
        <FeedTabs locale={locale} active="following" {...tabFlags} />
        <SocialGuestGate
          loginHref={loginHref}
          registerHref={registerHref}
          copyKey="guestSignInFollowing"
        />
      </div>
    )
  }

  const [posts, t] = await Promise.all([
    listFollowingFeedPosts(userId),
    getTranslations('product:social'),
  ])
  const personas = await getPersonas(
    posts.map((p) => p.authorUserId),
    viewer,
  )
  const items = posts.map((post) => ({
    post,
    author: personas.get(post.authorUserId) ?? null,
  }))

  return (
    <div className="sf-social-feed-page">
      <FeedTabs locale={locale} active="following" {...tabFlags} />
      <div className="sf-social-feed-column">
        <FeedPostList
          items={items}
          locale={locale}
          emptyMessage={t('emptyNoFollowingPosts')}
          showShare={pack.settings.allowShare}
        />
      </div>
    </div>
  )
}
