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

import { listAcceptedFriendIds } from '../feed-store'
import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { socialPublicNavFlags } from '../pack-settings'
import { listMutedAuthorIdsForViewer } from '../quiet-store'
import { loadSocialModuleSettings } from '../settings'
import { viewerMayModerateSocialContent } from '../staff-grant'
import { arrangeStoryTray } from '../story-tray'
import { listViewerStoryReactions } from '../reactions-store'
import { listStoryTray, listStoryViewersForAuthor } from '../stories-store'
import { DeleteStoryButton } from './StoryActions'
import { FeedTabs } from './FeedTabs'
import { socialGuestAuthHrefs } from './social-guest-ctas'
import { SocialGuestGate } from './SocialGuestGate'
import { StoryCover, storiesSurfaceHref } from './StoryTray'
import { StoryTraySection } from './StoryTraySection'

type Args = {
  params: Promise<{ locale: string }>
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
    title: 'Stories',
    description: `Stories on ${siteName} — 24 hours, then gone.`,
  }
}

/** Stories tray — `/feed/stories`. */
export default async function SocialStoriesPage({ params }: Args) {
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
  if (!pack.settings.allowStories) notFound()
  const tabFlags = socialPublicNavFlags(pack.settings)

  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  const nextPath = withLocalePrefix('/feed/stories', locale)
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
  const surfaceHref = storiesSurfaceHref(locale)

  if (!userId) {
    return (
      <div className="sf-social-feed-page sf-social-stories-page">
        <FeedTabs locale={locale} active="stories" {...tabFlags} />
        <SocialGuestGate
          loginHref={loginHref}
          registerHref={registerHref}
          copyKey="guestSignInStories"
        />
      </div>
    )
  }

  const [friendIds, canModerate, mutedAuthorIds, t] = await Promise.all([
    listAcceptedFriendIds(userId),
    viewerMayModerateSocialContent(userId),
    listMutedAuthorIdsForViewer(userId),
    getTranslations('product:social'),
  ])
  const tray = await listStoryTray(userId, friendIds)
  const storyReactions = await listViewerStoryReactions(
    userId,
    tray.map((row) => row.story.id),
  )
  const viewerStoryReactions: Record<string, (typeof storyReactions)[number]['kind']> = {}
  for (const row of storyReactions) viewerStoryReactions[row.targetId] = row.kind
  const ownStories = tray.filter((row) => row.story.authorUserId === userId)
  const friendsStories = tray.filter((row) => row.story.authorUserId !== userId)

  const authorIds = [...new Set([userId, ...friendsStories.map((row) => row.story.authorUserId)])]
  const personas = await getPersonas(authorIds, viewer)
  const self = personas.get(userId)

  const trayBubbles = arrangeStoryTray({
    rows: tray.map((row) => ({
      storyId: row.story.id,
      authorUserId: row.story.authorUserId,
      mediaId: row.story.mediaId,
      seen: row.seen,
      mimeType: row.story.mimeType,
      background: row.story.background,
      layers: row.story.layers,
      effect: row.story.effect,
      tags: row.tags,
      aiLabeled: row.story.aiLabeled,
      stickers: row.story.stickers,
      musicProvider: row.story.musicProvider,
      musicTrackId: row.story.musicTrackId,
      musicTitle: row.story.musicTitle,
      musicArtist: row.story.musicArtist,
      mediaScale: row.story.mediaScale,
      mediaX: row.story.mediaX,
      mediaY: row.story.mediaY,
    })),
    viewerUserId: userId,
    surfaceHref,
    yourStoryLabel: t('yourStory'),
    labelForAuthor: (authorId) => {
      const persona = personas.get(authorId)
      return (
        persona?.displayName?.trim() ||
        (persona?.handle?.trim() ? `@${persona.handle.trim()}` : t('audienceFriends'))
      )
    },
    canModerate,
    groupOthers: false,
    mutedAuthorIds,
  })

  const ownViewerLists = await Promise.all(
    ownStories.map(async (row) => ({
      storyId: row.story.id,
      viewers: await listStoryViewersForAuthor(row.story.id, userId),
    })),
  )
  const viewersByStory = new Map(ownViewerLists.map((row) => [row.storyId, row.viewers]))

  return (
    <div className="sf-social-feed-page sf-social-stories-page">
      <FeedTabs locale={locale} active="stories" {...tabFlags} />
      <div className="sf-social-feed-column">
        <section className="sf-social-stories-tray" aria-label="Friends’ stories">
          <h2 className="sf-social-section-heading">Tray</h2>
          <StoryTraySection
            items={trayBubbles}
            emptyMessage={t('emptyNoStories')}
            ariaLabel={t('storiesAriaLabel')}
            style={pack.settings.storyTrayStyle}
            closeLabel={t('closeStoryPanel')}
            newStoryHeading={t('newStoryHeading')}
            yourStoryLabel={t('yourStory')}
            allStoriesLabel={t('allStories')}
            createHint={t('storyCreateHint')}
            deleteStoryLabel={t('deleteStory')}
            deleteStoryMessage={t('deleteStoryConfirm')}
            replyPlaceholder={t('storyReplyPlaceholder')}
            reactionsLabel={t('storyReactionsLabel')}
            chatEnabled={isCatalogModuleEnabled(settings, MODULE_IDS.chat)}
            allowStoryReactions={pack.settings.allowReactionsOnStories}
            viewerStoryReactions={viewerStoryReactions}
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
        </section>

        <section className="sf-social-stories-mine" aria-label="Your stories">
          <h2 className="sf-social-section-heading">Your stories</h2>
          {ownStories.length === 0 ? (
            <p className="layout-muted">You have no active stories.</p>
          ) : (
            <ul className="sf-social-stories-detail-list">
              {ownStories.map(({ story }) => {
                const viewers = viewersByStory.get(story.id) ?? []
                return (
                  <li key={story.id} className="sf-social-stories-detail-item">
                    <StoryCover
                      mediaId={story.mediaId}
                      mimeType={story.mimeType}
                      background={story.background}
                      className="sf-social-stories-detail-media"
                    />
                    <div className="sf-social-stories-detail-meta">
                      <span className="layout-muted">
                        {viewers.length} viewer{viewers.length === 1 ? '' : 's'}
                        {viewers.length > 0 ? ` · ${viewers.join(', ')}` : ''}
                      </span>
                      <DeleteStoryButton
                        storyId={story.id}
                        label={t('deleteStory')}
                        confirmMessage={t('deleteStoryConfirm')}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
