import type { Metadata } from 'next'
import Link from 'next/link'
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
import type { Persona } from '@/modules/profiles/api'
import { getPersonas, personaMediaSrc } from '@/modules/profiles/api.server'

import { feedOlderHref, readFeedCursor } from '../feed'
import { selectFeedSearchHits } from '../feed-search'
import { listAcceptedFriendIds, listHomeFeedPosts } from '../feed-store'
import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { groupCoverMediaSrc, groupHref } from '../groups'
import {
  listActiveMemberGroupIds,
  listGroupsDirectory,
  listOwnedGroups,
  type GroupDirectoryItem,
} from '../groups-store'
import { socialPublicNavFlags } from '../pack-settings'
import { listAdminPageIds, listLikedPageIds } from '../pages-store'
import {
  listBlockedPeerIds,
  listPeopleDirectory,
  type PeopleDirectoryItem,
} from '../people-store'
import { memberFeedHref, type PostRecord } from '../posts'
import {
  listHiddenPostIdsForViewer,
  listMutedAuthorIdsForViewer,
} from '../quiet-store'
import { listViewerStoryReactions } from '../reactions-store'
import { loadSocialModuleSettings } from '../settings'
import { viewerMayModerateSocialContent } from '../staff-grant'
import { arrangeStoryTray } from '../story-tray'
import { listStoryTray } from '../stories-store'
import { FeedComposer } from './FeedComposer'
import { FeedOlderLink } from './FeedOlderLink'
import { FeedPostList, type FeedPostListItem } from './FeedPostList'
import { FeedTabs } from './FeedTabs'
import { RequestFriendButton } from './PeopleActions'
import { socialGuestAuthHrefs } from './social-guest-ctas'
import { SocialGuestGate } from './SocialGuestGate'
import { storiesSurfaceHref } from './StoryTray'
import { StoryTraySection } from './StoryTraySection'

type Args = { params: Promise<{ locale: string }> }

type HomeFeedSearch = { before?: string; beforeId?: string; q?: string }

const HOME_FEED_SEARCH_LIMIT = 100

/**
 * Signed-in feed search. People stay on listPeopleDirectory.
 * Group names come from listGroupsDirectory, then the pure name check.
 * Posts come from the home-feed reader, then selectFeedSearchHits.
 */
async function loadHomeFeedSearch(viewerUserId: string, q: string) {
  const [
    people,
    directory,
    feedPosts,
    friendIds,
    blockedPeerIds,
    memberGroupIds,
    likedPageIds,
    adminPageIds,
    hiddenPostIds,
    mutedAuthorIds,
    canManagePosts,
  ] = await Promise.all([
    listPeopleDirectory(viewerUserId, { q, limit: HOME_FEED_SEARCH_LIMIT }),
    listGroupsDirectory({ q, limit: HOME_FEED_SEARCH_LIMIT }),
    listHomeFeedPosts(viewerUserId, { limit: HOME_FEED_SEARCH_LIMIT }),
    listAcceptedFriendIds(viewerUserId),
    listBlockedPeerIds(viewerUserId),
    listActiveMemberGroupIds(viewerUserId),
    listLikedPageIds(viewerUserId),
    listAdminPageIds(viewerUserId),
    listHiddenPostIdsForViewer(viewerUserId),
    listMutedAuthorIdsForViewer(viewerUserId),
    viewerMayModerateSocialContent(viewerUserId),
  ])
  const hits = selectFeedSearchHits({
    query: q,
    posts: feedPosts,
    groups: directory.map((row) => row.group),
    viewerUserId,
    facts: {
      friendIds: new Set(friendIds),
      blockedPeerIds,
      hiddenAuthorIds: new Set<string>(),
      canManagePosts,
      memberGroupIds: new Set(memberGroupIds),
      likedPageIds: new Set(likedPageIds),
      adminPageIds: new Set(adminPageIds),
      hiddenPostIds,
      mutedAuthorIds,
    },
  })
  const hitGroupIds = new Set(hits.groups.map((group) => group.id))
  return {
    people,
    groups: directory.filter((row) => hitGroupIds.has(row.group.id)),
    posts: hits.posts,
  }
}

function FeedSearchResults({
  people,
  groups,
  postItems,
  personas,
  locale,
  peopleLabel,
  groupsLabel,
  emptyMessage,
  showShare,
  showSave,
  ownedGroups,
}: {
  people: PeopleDirectoryItem[]
  groups: GroupDirectoryItem[]
  postItems: FeedPostListItem[]
  personas: Map<string, Persona>
  locale: string
  peopleLabel: string
  groupsLabel: string
  emptyMessage: string
  showShare: boolean
  showSave: boolean
  ownedGroups: { id: string; name: string }[]
}) {
  const noHits = people.length === 0 && groups.length === 0 && postItems.length === 0
  return (
    <div className="sf-social-people-page">
      {people.length > 0 ? (
        <section className="sf-social-people-directory" aria-label={peopleLabel}>
          <h2 className="sf-social-section-heading">{peopleLabel}</h2>
          <ul className="sf-social-people-list">
            {people.map((row) => {
              const persona = personas.get(row.userId)
              const name =
                persona?.displayName?.trim() ||
                row.displayName ||
                (row.handle ? `@${row.handle}` : row.userId)
              const handle = (persona?.handle || row.handle).trim()
              const href = handle
                ? withLocalePrefix(memberFeedHref(handle), locale)
                : withLocalePrefix('/feed', locale)
              const avatar = personaMediaSrc(persona?.avatarMediaId || row.avatarMediaId)
              return (
                <li key={row.userId} className="sf-social-people-item">
                  <Link href={href} className="sf-social-people-link">
                    {avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatar}
                        alt=""
                        className="sf-social-people-avatar"
                        width={40}
                        height={40}
                      />
                    ) : (
                      <span className="sf-social-people-avatar sf-social-people-avatar-empty" />
                    )}
                    <span className="sf-social-people-copy">
                      <span className="sf-social-people-name">{name}</span>
                    </span>
                  </Link>
                  <RequestFriendButton userId={row.userId} status={row.friendStatus} />
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
      {groups.length > 0 ? (
        <section className="sf-social-directory" aria-label={groupsLabel}>
          <h2 className="sf-social-section-heading">{groupsLabel}</h2>
          <ul className="sf-social-directory-grid">
            {groups.map(({ group, memberCount }) => {
              const coverSrc = groupCoverMediaSrc(group.coverMediaId)
              return (
                <li key={group.id} className="sf-social-directory-card">
                  <Link
                    href={withLocalePrefix(groupHref(group.slug), locale)}
                    className="sf-social-directory-card-link"
                  >
                    {coverSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={coverSrc} alt="" className="sf-social-directory-card-cover" />
                    ) : (
                      <span
                        className="sf-social-directory-card-cover sf-social-directory-card-cover-empty"
                        aria-hidden
                      />
                    )}
                    <span className="sf-social-directory-card-body">
                      <span className="sf-social-directory-card-title">{group.name}</span>
                      <span className="sf-social-directory-card-meta">
                        {memberCount} member{memberCount === 1 ? '' : 's'}
                      </span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
      {postItems.length > 0 ? (
        <FeedPostList
          items={postItems}
          locale={locale}
          showShare={showShare}
          showSave={showSave}
          ownedGroups={ownedGroups}
        />
      ) : null}
      {noHits ? <p className="sf-social-feed-empty">{emptyMessage}</p> : null}
    </div>
  )
}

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
export default async function SocialHomeFeedPage({
  params,
  searchParams,
}: Args & { searchParams: Promise<HomeFeedSearch> }) {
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

  const q = pack.settings.allowSearch ? (query.q ?? '').trim().slice(0, 100) : ''
  const searching = q.length > 0
  const pageSize = pack.settings.feedPageSize
  const feedCursor = searching ? null : readFeedCursor(query.before, query.beforeId)
  const [feedPosts, searchResult, ownedGroups, friendIds, canModerate, mutedAuthorIds, t] =
    await Promise.all([
      searching
        ? Promise.resolve([] as PostRecord[])
        : listHomeFeedPosts(userId, { limit: pageSize, cursor: feedCursor }),
      searching ? loadHomeFeedSearch(userId, q) : Promise.resolve(null),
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
  const posts = searchResult?.posts ?? feedPosts
  const tray =
    pack.settings.allowStories ? await listStoryTray(userId, friendIds) : []
  const storyReactions =
    userId && tray.length > 0
      ? await listViewerStoryReactions(
          userId,
          tray.map((row) => row.story.id),
        )
      : []
  const viewerStoryReactions: Record<string, (typeof storyReactions)[number]['kind']> = {}
  for (const row of storyReactions) viewerStoryReactions[row.targetId] = row.kind
  const storyAuthorIds = [...new Set(tray.map((row) => row.story.authorUserId))]
  const personas = await getPersonas(
    [
      ...new Set([
        userId,
        ...posts.map((p) => p.authorUserId),
        ...storyAuthorIds,
        ...(searchResult?.people.map((person) => person.userId) ?? []),
      ]),
    ],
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
    pack.settings.allowCheckin ||
    pack.settings.allowChallenge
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
        surfaceHref: storiesSurfaceHref(locale),
        yourStoryLabel: t('yourStory'),
        labelForAuthor: (authorId) =>
          authorBubbleLabel(authorId, userId, personas, t('yourStory'), t('storyLabel')),
        canModerate,
        mutedAuthorIds,
      })
    : []
  const audienceGroups = ownedGroups.map((group) => ({ id: group.id, name: group.name }))
  const lastPost = !searchResult && posts.length === pageSize ? posts.at(-1) : undefined
  const olderHref = feedOlderHref(nextPath, lastPost, pageSize, posts.length)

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
          </div>
        ) : null}
        {showComposer ? (
          <FeedComposer
            ownedGroups={audienceGroups}
            defaultAudience={pack.settings.defaultPostAudience}
            authorName={authorName}
            authorAvatarSrc={personaMediaSrc(self?.avatarMediaId) || null}
            allowText={pack.settings.allowText}
            allowMedia={pack.settings.allowMedia}
            allowPostVideo={pack.settings.allowPostVideo}
            allowLink={pack.settings.allowLink}
            allowPoll={pack.settings.allowPoll}
            allowCheckin={pack.settings.allowCheckin}
            allowChallenge={pack.settings.allowChallenge}
            challengeMinLengthDays={pack.settings.challengeMinLengthDays}
            challengeMaxLengthDays={pack.settings.challengeMaxLengthDays}
            allowChallengeWindow24={pack.settings.allowChallengeWindow24}
            allowChallengeWindow48={pack.settings.allowChallengeWindow48}
            maxImages={pack.settings.maxImagesPerPost}
            imageMaxWidth={pack.settings.feedImageMaxWidthPx}
            imageMaxHeight={pack.settings.feedImageMaxHeightPx}
          />
        ) : null}
        {searchResult ? (
          <FeedSearchResults
            people={searchResult.people}
            groups={searchResult.groups}
            postItems={items}
            personas={personas}
            locale={locale}
            peopleLabel={t('navPeople')}
            groupsLabel={t('navGroups')}
            emptyMessage={t('emptyNoPostsInFeed')}
            showShare={pack.settings.allowShare}
            showSave
            ownedGroups={audienceGroups}
          />
        ) : (
          <FeedPostList
            items={items}
            locale={locale}
            emptyMessage={t('emptyNoPostsInFeed')}
            showShare={pack.settings.allowShare}
            showSave
            ownedGroups={audienceGroups}
          />
        )}
        {olderHref ? <FeedOlderLink href={olderHref} label={t('feedOlderPosts')} /> : null}
      </div>
    </div>
  )
}
