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
import { getPersonas, personaMediaSrc } from '@/modules/profiles/api.server'

import { listAcceptedFriendIds, listHomeFeedPosts } from '../feed-store'
import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { listOwnedGroups } from '../groups-store'
import { socialPublicNavFlags } from '../pack-settings'
import { loadSocialModuleSettings } from '../settings'
import { listStoryTray, type StoryTrayItem } from '../stories-store'
import { FeedComposer } from './FeedComposer'
import { FeedPostList } from './FeedPostList'
import { FeedTabs } from './FeedTabs'
import { socialGuestAuthHrefs } from './social-guest-ctas'
import { SocialGuestGate } from './SocialGuestGate'
import { storiesSurfaceHref, type StoryTrayBubble } from './StoryTray'
import { StoryTraySection } from './StoryTraySection'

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
    title: 'Feed',
    description: `Member feed on ${siteName}.`,
  }
}

function authorBubbleLabel(
  authorUserId: string,
  viewerUserId: string,
  personas: Map<string, { displayName?: string | null; handle?: string | null }>,
  yourStory: string,
  storyLabel: string,
): string {
  if (authorUserId === viewerUserId) return yourStory
  const persona = personas.get(authorUserId)
  if (persona?.displayName?.trim()) return persona.displayName.trim()
  if (persona?.handle?.trim()) return `@${persona.handle.trim()}`
  return storyLabel
}

/** One cover per author — newest media, unseen ring if any story is unseen. Own story stays on the create card. */
function groupStoryBubbles(
  tray: StoryTrayItem[],
  viewerUserId: string,
  locale: string,
  personas: Map<string, { displayName?: string | null; handle?: string | null }>,
  yourStory: string,
  storyLabel: string,
): { bubbles: StoryTrayBubble[]; ownStory: { storyId: string; mediaId: string } | null } {
  const href = storiesSurfaceHref(locale)
  const byAuthor = new Map<
    string,
    { storyId: string; mediaId: string; seen: boolean }
  >()
  for (const row of tray) {
    const authorId = row.story.authorUserId
    const existing = byAuthor.get(authorId)
    if (!existing) {
      byAuthor.set(authorId, {
        storyId: row.story.id,
        mediaId: row.story.mediaId,
        seen: row.seen,
      })
      continue
    }
    if (!row.seen) existing.seen = false
  }

  const own = byAuthor.get(viewerUserId) ?? null
  const bubbles: StoryTrayBubble[] = []
  for (const [authorId, row] of byAuthor) {
    if (authorId === viewerUserId) continue
    bubbles.push({
      key: authorId,
      storyId: row.storyId,
      mediaId: row.mediaId,
      label: authorBubbleLabel(authorId, viewerUserId, personas, yourStory, storyLabel),
      seen: row.seen,
      href: `${href}#story-${encodeURIComponent(row.storyId)}`,
    })
  }
  bubbles.sort((a, b) => {
    if (a.seen !== b.seen) return a.seen ? 1 : -1
    return 0
  })
  return {
    bubbles,
    ownStory: own ? { storyId: own.storyId, mediaId: own.mediaId } : null,
  }
}

/** Home friends feed + text composer — `/[locale]/feed`. */
export default async function SocialHomeFeedPage({ params }: Args) {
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

  const userId = session?.user?.id ? String(session.user.id).trim() : ''

  const pack = await loadSocialModuleSettings()
  const tabFlags = socialPublicNavFlags(pack.settings)
  const nextPath = withLocalePrefix('/feed', locale)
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
        <FeedTabs locale={locale} active="feed" {...tabFlags} />
        <SocialGuestGate
          loginHref={loginHref}
          registerHref={registerHref}
          copyKey="guestSignInFeed"
        />
      </div>
    )
  }

  const [posts, ownedGroups, friendIds, t] = await Promise.all([
    listHomeFeedPosts(userId, { limit: pack.settings.feedPageSize }),
    listOwnedGroups(userId),
    pack.settings.allowStories ? listAcceptedFriendIds(userId) : Promise.resolve([] as string[]),
    getTranslations('product:social'),
  ])
  const tray =
    pack.settings.allowStories ? await listStoryTray(userId, friendIds) : []
  const storyAuthorIds = [...new Set(tray.map((row) => row.story.authorUserId))]
  const personas = await getPersonas(
    [...new Set([userId, ...posts.map((p) => p.authorUserId), ...storyAuthorIds])],
    viewer,
  )
  const self = personas.get(userId)
  const authorName =
    self?.displayName?.trim() ||
    (self?.handle?.trim() ? `@${self.handle.trim()}` : t('you'))
  const showComposer =
    pack.settings.allowText ||
    pack.settings.allowMedia ||
    pack.settings.allowLink ||
    pack.settings.allowPoll ||
    pack.settings.allowCheckin
  const items = posts.map((post) => ({
    post,
    author: personas.get(post.authorUserId) ?? null,
  }))
  const grouped =
    pack.settings.allowStories && tray.length > 0
      ? groupStoryBubbles(
          tray,
          userId,
          locale,
          personas,
          t('yourStory'),
          t('storyLabel'),
        )
      : { bubbles: [] as StoryTrayBubble[], ownStory: null }

  return (
    <div className="sf-social-feed-page">
      <FeedTabs locale={locale} active="feed" {...tabFlags} />
      <div className="sf-social-feed-column">
        {pack.settings.allowStories ? (
          <div className="sf-social-home-story-tray">
            <StoryTraySection
              items={grouped.bubbles}
              style={pack.settings.storyTrayStyle}
              ariaLabel={t('storiesAriaLabel')}
              closeLabel={t('closeStoryPanel')}
              newStoryHeading={t('newStoryHeading')}
              create={{
                label: grouped.ownStory ? t('yourStory') : t('createStory'),
                mode: pack.settings.storyCreateCard,
                avatarSrc: personaMediaSrc(self?.avatarMediaId) || null,
                ownStory: grouped.ownStory,
              }}
            />
          </div>
        ) : null}
        {showComposer ? (
          <FeedComposer
            ownedGroups={ownedGroups.map((g) => ({ id: g.id, name: g.name }))}
            defaultAudience={pack.settings.defaultPostAudience}
            authorName={authorName}
            authorAvatarSrc={personaMediaSrc(self?.avatarMediaId) || null}
            allowText={pack.settings.allowText}
            allowMedia={pack.settings.allowMedia}
            allowLink={pack.settings.allowLink}
            allowPoll={pack.settings.allowPoll}
            allowCheckin={pack.settings.allowCheckin}
            maxImages={pack.settings.maxImagesPerPost}
            imageMaxWidth={pack.settings.feedImageMaxWidthPx}
            imageMaxHeight={pack.settings.feedImageMaxHeightPx}
          />
        ) : null}
        <FeedPostList
          items={items}
          locale={locale}
          emptyMessage={t('emptyNoPostsInFeed')}
          showShare={pack.settings.allowShare}
          ownedGroups={ownedGroups.map((group) => ({ id: group.id, name: group.name }))}
        />
      </div>
    </div>
  )
}
