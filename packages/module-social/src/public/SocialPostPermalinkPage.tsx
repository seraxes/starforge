import type { Metadata } from 'next'
import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import { getAccessViewer } from '@/core/acl/access'
import { absoluteAssetUrl } from '@/core/content/metadata'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { withLocalePrefix } from '@/core/i18n/path'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'
import { getPersonas } from '@/modules/profiles/api.server'

import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { buildPostPermalinkMetadata } from '../post-permalink-metadata'
import { getPostPermalink } from '../posts-store'
import { socialPublicNavFlags } from '../pack-settings'
import { loadSocialModuleSettings } from '../settings'
import { FeedPostList } from './FeedPostList'
import { FeedTabs } from './FeedTabs'

type Args = { params: Promise<{ locale: string; id: string }> }

function permalinkImageUrl(post: {
  linkImageUrl: string | null
  media: readonly { mediaId: string }[]
}): string | undefined {
  const fromLink = absoluteAssetUrl(post.linkImageUrl)
  if (fromLink) return fromLink
  const mediaId = post.media[0]?.mediaId?.trim()
  if (!mediaId) return undefined
  return absoluteAssetUrl(`/api/media/${encodeURIComponent(mediaId)}`)
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { locale: localeParam, id } = await params
  const [settings, chrome, viewer] = await Promise.all([
    getSiteSettings(),
    getSiteChrome(),
    getAccessViewer(),
  ])
  const siteName = chrome.siteName || settings.siteName
  const notFoundMeta = { title: 'Not found' }

  if (!isValidLocaleCode(localeParam)) return notFoundMeta
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) return notFoundMeta

  const result = await getPostPermalink(viewer.userId?.trim() || null, decodeURIComponent(id))
  if (!result.ok) return notFoundMeta

  const post = result.post
  return buildPostPermalinkMetadata({
    siteName,
    audience: post.audience,
    body: post.body,
    imageUrl: permalinkImageUrl(post),
    guestCanRead: post.audience === 'public',
  })
}

/** Single post permalink — `/feed/post/[id]`. Denied reads are not-found. */
export default async function SocialPostPermalinkPage({ params }: Args) {
  const { locale: localeParam, id } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) notFound()

  const pack = await loadSocialModuleSettings()
  const tabFlags = socialPublicNavFlags(pack.settings)

  const viewer = await getAccessViewer()
  const viewerUserId = viewer.userId?.trim() || null
  const postId = decodeURIComponent(id)
  const nextPath = withLocalePrefix(
    `/feed/post/${encodeURIComponent(postId)}`,
    locale,
  )
  redirectGuestIfSocialLockdown({
    locale,
    nextPath,
    viewerUserId,
    settings: pack.settings,
  })
  const result = await getPostPermalink(viewerUserId, postId)
  if (!result.ok) notFound()

  const personas = await getPersonas([result.post.authorUserId], viewer)
  const items = [
    {
      post: result.post,
      author: personas.get(result.post.authorUserId) ?? null,
    },
  ]

  return (
    <div className="sf-social-feed-page sf-social-permalink-page">
      <FeedTabs locale={locale} active="feed" {...tabFlags} />
      <div className="sf-social-feed-column">
        <FeedPostList
          items={items}
          locale={locale}
          showShare={pack.settings.allowShare}
          commentsExpanded
        />
      </div>
    </div>
  )
}
