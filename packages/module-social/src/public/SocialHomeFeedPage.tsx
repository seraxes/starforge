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
import { listMutedAuthorIdsForViewer } from '../quiet-store'
import { loadSocialModuleSettings } from '../settings'
import { viewerMayModerateSocialContent } from '../staff-grant'
import { arrangeStoryTray } from '../story-tray'
import { listStoryTray } from '../stories-store'
import { FeedComposer } from './FeedComposer'
import { FeedPostList } from './FeedPostList'
import { FeedTabs } from './FeedTabs'
import { socialGuestAuthHrefs } from './social-guest-ctas'
import { SocialGuestGate } from './SocialGuestGate'
import { storiesSurfaceHref } from './StoryTray'
import { StoryTraySection } from './StoryTraySection'

type Args = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { locale: localeParam } = await params
  if (isValidLocaleCode(localeParam)) setRequestLocale(localeParam)
  const [settings, chrome, t] = await Promise.all([
    getSiteSettings(),
    getSiteChrome(),
    getTranslations('product:social'),
  ])
  const siteName = chrome.siteName || settings.siteName

  if (!isValidLocaleCode(localeParam)) {
    return { title: `Not found — ${siteName}` }
  }
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { title: `Not found — ${siteName}` }
  }

  return {
    title: t('navFeed'),
    description: t('metaFeedDescription', { siteName }),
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

  const [posts, ownedGroups, friendIds, canModerate, mutedAuthorIds, t] = await Promise.all([
    listHomeFeedPosts(userId, { limit: pack.settings.feedPageSize }),
    listOwnedGroups(userId),
    pack.settings.allowStories ? listAcceptedFriendIds(userId) : Promise.resolve([] as string[]),
    pack.settings.allowStories
      ? viewerMayModerateSocialContent(userId)
      : Promise.resolve(false),
    pack.settings.allowStories
      ? listMutedAuthorIdsForViewer(userId)
      : Promise.resolve(new Set<string>()),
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
  const storyBubbles = pack.settings.allowStories
    ? arrangeStoryTray({
        rows: tray.map((row) => ({
          storyId: row.story.id,
          authorUserId: row.story.authorUserId,
          mediaId: row.story.mediaId,
          seen: row.seen,
          mimeType: row.story.mimeType,
          layers: row.story.layers,
          effect: row.story.effect,
          tags: row.tags,
          aiLabeled: row.story.aiLabeled,
          stickers: row.story.stickers,
        })),
        viewerUserId: userId,
        surfaceHref: storiesSurfaceHref(locale),
        yourStoryLabel: t('yourStory'),
        labelForAuthor: (authorId) =>
          authorBubbleLabel(authorId, userId, personas, t('yourStory'), t('storyLabel')),
        canModerate,
        mutedAuthorIds,
      })
    : []

  return (
    <div className="sf-social-feed-page">
      <FeedTabs locale={locale} active="feed" {...tabFlags} />
      <div className="sf-social-feed-column">
        {pack.settings.allowStories ? (
          <div className="sf-social-home-story-tray">
            <StoryTraySection
              items={storyBubbles}
              style={pack.settings.storyTrayStyle}
              ariaLabel={t('storiesAriaLabel')}
              closeLabel={t('closeStoryPanel')}
              newStoryHeading={t('newStoryHeading')}
              yourStoryLabel={t('yourStory')}
              allStoriesLabel={t('allStories')}
              createHint={t('storyCreateHint')}
              deleteStoryLabel={t('deleteStory')}
              deleteStoryMessage={t('deleteStoryConfirm')}
              replyPlaceholder={t('storyReplyPlaceholder')}
              reactionsLabel={t('storyReactionsLabel')}
              muteLabel={t('storyMute')}
              unmuteLabel={t('storyUnmute')}
              pauseLabel={t('storyPause')}
              playLabel={t('storyPlay')}
              shareLabel={t('storyShareLink')}
              copiedLabel={t('storyLinkCopied')}
              menuLabel={t('storyMenu')}
              copyLinkLabel={t('storyCopyLink')}
              copyLinkHint={t('storyCopyLinkHint')}
              muteAuthorLabel={t('storyMuteAuthor')}
              mutingAuthorLabel={t('storyMutingAuthor')}
              reportLabel={t('storyReport')}
              reportSpamLabel={t('storyReportSpam')}
              reportHarassmentLabel={t('storyReportHarassment')}
              reportSentLabel={t('storyReportSent')}
              reportBackLabel={t('storyReportBack')}
              problemLabel={t('storyProblem')}
              problemHint={t('storyProblemHint')}
              problemSendLabel={t('storyProblemSend')}
              problemPendingLabel={t('storyProblemPending')}
              aiChipLabel={t('storyAiChip')}
              enabledReportReasons={pack.settings.enabledReportReasons}
              lifetimeHours={pack.settings.storyLifetimeHours}
              viewerUserId={userId}
              reactionIcons={pack.settings.reactionIcons}
              reactionIconColors={pack.settings.reactionIconColors}
              create={{
                label: t('createStory'),
                mode: pack.settings.storyCreateCard,
                avatarSrc: personaMediaSrc(self?.avatarMediaId) || null,
              }}
              allowMentions={pack.settings.allowMentions}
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
