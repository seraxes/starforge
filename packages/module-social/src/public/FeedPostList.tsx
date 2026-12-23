import React from 'react'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'

import { getAccessViewer, viewerMayAccessAdminResource } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { withLocalePrefix } from '@/core/i18n'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { RichContent } from '@/modules/rich-editor/api'
import { isEmojiInsertEnabled } from '@/modules/rich-editor/api.server'
import type { Persona } from '@/modules/profiles/api'
import { getPersonas, personaMediaSrc } from '@/modules/profiles/api.server'

import { listChallengeCardsForPosts } from '../challenge-store'
import { listCommentsForPosts } from '../comments-store'
import { listAcceptedFriends } from '../feed-store'
import { listSavedPostIdsForPosts } from '../mentions-tags-saves-store'
import { listFeedPollResultsForViewer } from '../polls-checkin-store'
import { listMutedAuthorIdsForViewer } from '../quiet-store'
import { listModeratorGroupIds } from '../groups-store'
import {
  memberFeedHref,
  permalinkHref,
  type PostRecord,
} from '../posts'
import { resolveReactionIconImageUrls } from '../reaction-icons-resolve'
import { listFeedReactions } from '../reactions-store'
import { listShareCards, listShareEngagementByTargetIds } from '../share-links-store'
import { loadSocialModuleSettings } from '../settings'
import { ChallengePostActions } from './ChallengePostActions'
import { FeedPostMedia } from './FeedPostMedia'
import { QuietPostShell } from './QuietPostShell'
import { PollPostActions } from './PollPostActions'
import { PostAudienceControl, type AudienceGroup } from './PostAudienceControl'
import {
  PostManageBody,
  PostManageProvider,
  PostManageTools,
} from './PostManageMenu'
import {
  PostConversation,
  type ConversationComment,
  type ConversationReaction,
  type ConversationSharer,
} from './PostConversation'
import { GroupHoldActions } from './GroupActions'
import { SavePostActions } from './SavePostActions'
import { SocialAvatar } from './SocialAvatar'
import { SocialEmojiInsertProvider } from './SocialEmojiInsert'

export type FeedPostListItem = {
  post: PostRecord
  author: Persona | null
}

function authorLabel(author: Persona | null, userId: string): string {
  if (author?.displayName?.trim()) return author.displayName.trim()
  if (author?.handle?.trim()) return `@${author.handle.trim()}`
  return userId
}

function authorHref(author: Persona | null, locale: string): string | null {
  if (!author) return null
  const handle = author.handle?.trim()
  if (!handle) return author.href ? withLocalePrefix(author.href, locale) : null
  return withLocalePrefix(memberFeedHref(handle), locale)
}

function compactTime(date: Date, justNow: string): string {
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000)
  if (minutes < 1) return justNow
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d`
  return date.toISOString().slice(0, 10)
}

/** Chronological post cards for home feed and member walls. */
export async function FeedPostList({
  items,
  locale,
  emptyMessage,
  showShare = false,
  showSave = false,
  savedPostIds,
  viewerUserId = null,
  pollVotesByPostId,
  commentsExpanded = false,
  ownedGroups = [],
  emojiInsertEnabled,
}: {
  items: FeedPostListItem[]
  locale: string
  emptyMessage?: string
  /** Member feed surfaces that allow reshare. */
  showShare?: boolean
  /** Show Save / Unsave when the viewer is signed in. */
  showSave?: boolean
  /** Post ids already saved by the viewer (Unsave label). */
  savedPostIds?: ReadonlySet<string>
  /** Signed-in viewer (poll author / vote highlight). */
  viewerUserId?: string | null
  /** Viewer’s selected option id per poll post. */
  pollVotesByPostId?: ReadonlyMap<string, string>
  /** Permalink shows every top-level comment. The feed keeps a short preview. */
  commentsExpanded?: boolean
  /** Groups the viewer owns, so they can move their own post into one. */
  ownedGroups?: AudienceGroup[]
  /** Rich-editor pack switch; omit to load `isEmojiInsertEnabled()`. */
  emojiInsertEnabled?: boolean
}) {
  const t = await getTranslations('product:social')
  const resolvedEmpty = emptyMessage ?? t('emptyNoPostsYet')
  if (items.length === 0) {
    return <p className="layout-muted sf-social-feed-empty">{resolvedEmpty}</p>
  }

  const audienceLabel: Record<PostRecord['audience'], string> = {
    only_me: t('audienceOnlyMe'),
    friends: t('audienceFriends'),
    group: t('audienceGroup'),
    public: t('audiencePublic'),
  }
  const justNow = t('justNow')

  const pack = await loadSocialModuleSettings()
  const site = await getSiteSettings()
  const emojiEnabled =
    emojiInsertEnabled === undefined ? await isEmojiInsertEnabled() : emojiInsertEnabled
  const reactionIcons = isCatalogModuleEnabled(site, MODULE_IDS.fontAwesome)
    ? pack.settings.reactionIcons
    : null
  const reactionIconColors = reactionIcons ? pack.settings.reactionIconColors : null
  const reactionIconImageUrls = await resolveReactionIconImageUrls(
    pack.settings.reactionIconMediaIds,
  )
  const session = await getAppSession()
  const sessionUserId = session?.user?.id ? String(session.user.id).trim() : ''
  const viewerId = viewerUserId?.trim() || sessionUserId || null
  const storedComments = await listCommentsForPosts(
    items.map((item) => item.post.id),
    viewerId,
  )
  const visibleComments = storedComments.filter(
    (comment) =>
      (!comment.staffHidden && !comment.groupModeratorHidden) ||
      comment.authorUserId === viewerId,
  )
  const reactionRows = await listFeedReactions(
    items.map((item) => item.post.id),
    visibleComments.map((comment) => comment.id),
    viewerId,
  )
  const viewer = await getAccessViewer()
  const canModerateContent = Boolean(
    viewerId &&
      viewer.userId === viewerId &&
      (await viewerMayAccessAdminResource(viewer, 'admin.social', 'edit')),
  )
  const mutedAuthorIds = viewerId
    ? await listMutedAuthorIdsForViewer(viewerId)
    : new Set<string>()
  const moderatorGroupIds = viewerId
    ? new Set(await listModeratorGroupIds(viewerId))
    : new Set<string>()
  const resolvedSavedPostIds =
    savedPostIds ??
    (showSave && viewerId
      ? await listSavedPostIdsForPosts(
          viewerId,
          items.map((item) => item.post.id),
        )
      : undefined)
  const engagementShareTargetIds = [
    ...new Set(
      items.map((item) =>
        item.post.kind === 'share' && item.post.sharedPostId?.trim()
          ? item.post.sharedPostId.trim()
          : item.post.id,
      ),
    ),
  ]
  const shareEngagementRows = await listShareEngagementByTargetIds(
    engagementShareTargetIds,
    viewerId,
  )
  const pollResultsByPostId = await listFeedPollResultsForViewer(
    items.map((item) => item.post),
    viewerId,
  )
  const challengePostIds = items
    .filter((item) => item.post.kind === 'challenge')
    .map((item) => item.post.id)
  const challengeCards = await listChallengeCardsForPosts(challengePostIds)
  const challengeCreatorIds = [
    ...new Set(
      [...challengeCards.values()].map((card) => card.challenge.creatorUserId),
    ),
  ]
  const challengeFriendsByCreator = new Map<
    string,
    Awaited<ReturnType<typeof listAcceptedFriends>>
  >()
  if (viewerId && challengeCreatorIds.length > 0) {
    await Promise.all(
      challengeCreatorIds.map(async (creatorId) => {
        challengeFriendsByCreator.set(
          creatorId,
          await listAcceptedFriends(creatorId, 100),
        )
      }),
    )
  }
  const shareCountByTarget = new Map<string, number>()
  const sharersByTarget = new Map<string, ConversationSharer[]>()
  for (const row of shareEngagementRows) {
    shareCountByTarget.set(row.targetPostId, (shareCountByTarget.get(row.targetPostId) ?? 0) + 1)
  }
  const challengePersonaIds = [
    ...new Set([
      ...[...challengeCards.values()].flatMap((card) =>
        card.entries.map((entry) => entry.userId),
      ),
      ...[...challengeFriendsByCreator.values()].flatMap((rows) =>
        rows.map((row) => row.userId),
      ),
    ]),
  ]
  const commentAuthors = await getPersonas(
    [
      ...new Set([
        ...visibleComments.map((comment) => comment.authorUserId),
        ...reactionRows.map((row) => row.actorUserId),
        ...shareEngagementRows.map((row) => row.authorUserId),
        ...challengePersonaIds,
      ]),
    ],
    viewer,
  )
  const reactorNames: Record<string, string> = {}
  for (const row of reactionRows) {
    if (reactorNames[row.actorUserId]) continue
    const persona = commentAuthors.get(row.actorUserId) ?? null
    reactorNames[row.actorUserId] = authorLabel(persona, row.actorUserId)
  }
  for (const row of shareEngagementRows) {
    const list = sharersByTarget.get(row.targetPostId) ?? []
    if (list.length >= 40) {
      sharersByTarget.set(row.targetPostId, list)
      continue
    }
    const persona = commentAuthors.get(row.authorUserId) ?? null
    list.push({
      sharePostId: row.sharePostId,
      authorUserId: row.authorUserId,
      authorName: authorLabel(persona, row.authorUserId),
      createdAt: row.createdAt.toISOString(),
    })
    sharersByTarget.set(row.targetPostId, list)
  }
  const shareCards = await listShareCards(
    viewerId,
    items.filter((item) => item.post.kind === 'share').map((item) => item.post.id),
  )
  const shareTargetAuthorIds = [
    ...new Set(
      [...shareCards.values()]
        .map((row) => row.target?.authorUserId ?? '')
        .filter((id) => id.length > 0),
    ),
  ]
  const shareTargetAuthors =
    shareTargetAuthorIds.length > 0
      ? await getPersonas(shareTargetAuthorIds, viewer)
      : new Map<string, Persona>()
  const commentsByPost = new Map<string, ConversationComment[]>()
  for (const comment of visibleComments) {
    const author = commentAuthors.get(comment.authorUserId) ?? null
    const name = authorLabel(author, comment.authorUserId)
    const row: ConversationComment = {
      id: comment.id,
      postId: comment.postId,
      authorUserId: comment.authorUserId,
      authorName: name,
      authorHref: authorHref(author, locale),
      authorAvatarSrc: personaMediaSrc(author?.avatarMediaId) || null,
      body: comment.body,
      parentCommentId: comment.parentCommentId,
      createdAt: comment.createdAt.toISOString(),
      editedAt: comment.editedAt ? comment.editedAt.toISOString() : null,
    }
    const list = commentsByPost.get(comment.postId) ?? []
    list.push(row)
    commentsByPost.set(comment.postId, list)
  }
  const reactions: ConversationReaction[] = reactionRows.map((row) => ({
    actorUserId: row.actorUserId,
    targetType: row.targetType,
    targetId: row.targetId,
    kind: row.kind,
  }))
  const mediaStyle = {
    '--sf-social-media-max-width': `${pack.settings.feedImageMaxWidthPx}px`,
    '--sf-social-media-max-height': `${pack.settings.feedImageMaxHeightPx}px`,
  } as React.CSSProperties

  return (
    <SocialEmojiInsertProvider enabled={emojiEnabled}>
    <ul className="sf-social-feed-list" style={mediaStyle}>
      {items.map(({ post, author }) => {
        const name = authorLabel(author, post.authorUserId)
        const profileHref = authorHref(author, locale)
        const postHref = withLocalePrefix(permalinkHref(post.id), locale)
        const isAuthor = viewerId === post.authorUserId
        const isGroupModerator = Boolean(
          canModerateContent ||
            (post.groupId && moderatorGroupIds.has(post.groupId)),
        )
        const canHideGroupWall = Boolean(
          isGroupModerator &&
            post.groupId &&
            post.audience === 'group' &&
            !post.groupHold &&
            !post.groupModeratorHidden &&
            (!isAuthor || canModerateContent),
        )
        const canHideGroupComment = Boolean(
          isGroupModerator && post.groupId && post.audience === 'group',
        )
        const commentsAllowed =
          pack.settings.allowComments && !post.groupHold
        const avatarSrc = personaMediaSrc(author?.avatarMediaId) || null
        const showOptions = Boolean(viewerId)
        const shareTargetId =
          post.kind === 'share' && post.sharedPostId?.trim()
            ? post.sharedPostId.trim()
            : post.id
        const cardShareCount = shareCountByTarget.get(shareTargetId) ?? 0
        const cardSharers = sharersByTarget.get(shareTargetId) ?? []
        const shareCard = shareCards.get(post.id) ?? null
        const shareTarget =
          shareCard && !shareCard.targetOmitted ? shareCard.target : null
        const targetAuthor = shareTarget
          ? (shareTargetAuthors.get(shareTarget.authorUserId) ?? null)
          : null
        const targetName = shareTarget
          ? authorLabel(targetAuthor, shareTarget.authorUserId)
          : ''
        const targetProfileHref = shareTarget ? authorHref(targetAuthor, locale) : null
        const targetHref = shareTarget
          ? withLocalePrefix(permalinkHref(shareTarget.id), locale)
          : ''
        const targetAvatarSrc = shareTarget
          ? personaMediaSrc(targetAuthor?.avatarMediaId) || null
          : null
        const card = (
          <>
            <header className="sf-social-feed-item-head">
              <SocialAvatar src={avatarSrc} href={profileHref} size={40} label={name} />
              <div className="sf-social-feed-author">
                {profileHref ? (
                  <Link href={profileHref}>{name}</Link>
                ) : (
                  <span>{name}</span>
                )}
                {post.kind === 'share' && post.sharedPostId ? (
                  shareTarget ? (
                    <span className="layout-muted sf-social-feed-share">
                      {t('sharedAPostPrefix')}{' '}
                      <Link href={targetHref}>{t('sharedAPostLink')}</Link>
                    </span>
                  ) : (
                    <span className="layout-muted sf-social-feed-share">
                      {t('sharedContentUnavailable')}
                    </span>
                  )
                ) : null}
                <span className="layout-muted sf-social-feed-meta">
                  <Link href={postHref}>
                    <time
                      dateTime={post.createdAt.toISOString()}
                      title={post.createdAt.toISOString().slice(0, 16).replace('T', ' ')}
                    >
                      {compactTime(post.createdAt, justNow)}
                    </time>
                  </Link>
                </span>
              </div>
              <div className="sf-social-feed-item-tools">
                {showSave ? (
                  <SavePostActions
                    postId={post.id}
                    saved={Boolean(resolvedSavedPostIds?.has(post.id))}
                  />
                ) : null}
                {(isAuthor || canModerateContent) &&
                !post.groupHold &&
                !post.groupModeratorHidden ? (
                  <PostAudienceControl
                    postId={post.id}
                    audience={post.audience}
                    groupId={post.groupId}
                    ownedGroups={ownedGroups}
                  />
                ) : (
                  <span className="layout-muted sf-social-feed-audience">
                    {audienceLabel[post.audience]}
                  </span>
                )}
                {showOptions ? <PostManageTools /> : null}
              </div>
            </header>
            <div className="sf-social-feed-body">
              {post.pendingReview && (isAuthor || canModerateContent) ? (
                <p className="layout-muted sf-social-pending-review-notice">
                  {isAuthor
                    ? 'Waiting for staff review. Only you and moderators can see this post until it is approved.'
                    : 'Pending staff review — withheld from the audience until approved.'}
                </p>
              ) : null}
              {post.groupHold && (isAuthor || isGroupModerator) ? (
                <p className="layout-muted sf-social-group-hold-notice">
                  {isAuthor
                    ? t('groupHoldAuthorNotice')
                    : t('groupHoldModeratorNotice')}
                </p>
              ) : null}
              {post.groupModeratorHidden && (isAuthor || isGroupModerator) ? (
                <p className="layout-muted sf-social-group-hold-notice">
                  {t('groupModeratorHiddenNotice')}
                </p>
              ) : null}
              {isGroupModerator && (post.groupHold || post.groupModeratorHidden) ? (
                <GroupHoldActions
                  postId={post.id}
                  held={post.groupHold}
                  hidden={post.groupModeratorHidden}
                />
              ) : null}
              {showOptions ? (
                <PostManageBody>
                  {post.body.trim() ? <RichContent html={post.body} /> : null}
                </PostManageBody>
              ) : post.body.trim() ? (
                <RichContent html={post.body} />
              ) : null}
              {shareTarget ? (
                <article className="sf-social-feed-share-card">
                  <header className="sf-social-feed-share-card-head">
                    <SocialAvatar
                      src={targetAvatarSrc}
                      href={targetProfileHref}
                      size={32}
                      label={targetName}
                    />
                    <div className="sf-social-feed-share-card-author">
                      {targetProfileHref ? (
                        <Link href={targetProfileHref}>{targetName}</Link>
                      ) : (
                        <span>{targetName}</span>
                      )}
                      <Link
                        href={targetHref}
                        className="layout-muted sf-social-feed-share-card-time"
                      >
                        <time dateTime={shareTarget.createdAt.toISOString()}>
                          {compactTime(shareTarget.createdAt, justNow)}
                        </time>
                      </Link>
                    </div>
                  </header>
                  {shareTarget.body.trim() ? (
                    <div className="sf-social-feed-share-card-body">
                      <RichContent html={shareTarget.body} />
                    </div>
                  ) : null}
                  {shareTarget.media.length > 0 ? (
                    <FeedPostMedia
                      media={shareTarget.media}
                      authorName={targetName}
                      authorHref={targetProfileHref}
                      authorAvatarSrc={targetAvatarSrc}
                      createdAtLabel={compactTime(shareTarget.createdAt, justNow)}
                      createdAtIso={shareTarget.createdAt.toISOString()}
                      postHref={targetHref}
                      bodyHtml={shareTarget.body}
                      postId={shareTarget.id}
                      postKind={shareTarget.kind}
                      sharedPostId={shareTarget.sharedPostId}
                      postAudience={shareTarget.audience}
                      postGroupId={shareTarget.groupId}
                      postAuthorUserId={shareTarget.authorUserId}
                      reactorNames={{}}
                      sharers={[]}
                      shareCount={0}
                      comments={[]}
                      reactions={[]}
                      viewerUserId={viewerId}
                      canModerate={canModerateContent}
                      canHideGroupComment={canHideGroupComment}
                      mutedAuthorIds={mutedAuthorIds}
                      reactionKinds={pack.settings.enabledReactionKinds}
                      reactionIcons={reactionIcons}
                      reactionIconColors={reactionIconColors}
                      reactionIconImageUrls={reactionIconImageUrls}
                      showReactionLabels={pack.settings.showReactionLabels}
                      reactionIconSizePx={pack.settings.reactionIconSizePx}
                      reactionTrayHoverSizePx={pack.settings.reactionTrayHoverSizePx}
                      reactionTrayHoverEasing={pack.settings.reactionTrayHoverEasing}
                      allowComments={commentsAllowed}
                      allowCommentReactions={pack.settings.allowReactionsOnComments}
                      commentLengthLimit={pack.settings.commentLengthLimit}
                      showShare={showShare}
                    />
                  ) : null}
                  {shareTarget.linkUrl ? (
                    <p className="sf-social-feed-link">
                      <a
                        href={shareTarget.linkUrl}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        {shareTarget.linkTitle?.trim() || shareTarget.linkUrl}
                      </a>
                    </p>
                  ) : null}
                  {shareTarget.placeLabel ? (
                    <p className="sf-social-feed-checkin">
                      <span className="layout-muted">{t('checkedInAt')} </span>
                      <strong>{shareTarget.placeLabel}</strong>
                    </p>
                  ) : null}
                </article>
              ) : post.kind === 'share' && post.sharedPostId ? (
                <p className="layout-muted sf-social-feed-share-omitted">
                  {t('sharedContentUnavailable')}
                </p>
              ) : null}
              {post.kind === 'link' && post.linkUrl ? (
                <p className="sf-social-feed-link">
                  <a href={post.linkUrl} rel="noopener noreferrer" target="_blank">
                    {post.linkTitle?.trim() || post.linkUrl}
                  </a>
                  {post.linkDescription?.trim() ? (
                    <span className="layout-muted"> — {post.linkDescription.trim()}</span>
                  ) : null}
                </p>
              ) : null}
              {post.kind === 'challenge' ? (
                (() => {
                  const card = challengeCards.get(post.id)
                  if (!card) return null
                  const viewerEntry =
                    card.entries.find((entry) => entry.userId === viewerId) ?? null
                  const likeCounts = new Map<string, number>()
                  for (const like of card.likes) {
                    likeCounts.set(like.entryId, (likeCounts.get(like.entryId) ?? 0) + 1)
                  }
                  const viewerLike =
                    card.likes.find((like) => like.actorUserId === viewerId) ?? null
                  const invitedIds = new Set(card.entries.map((entry) => entry.userId))
                  const canInvite = Boolean(
                    viewerId &&
                      !card.challenge.lockedAt &&
                      (viewerId === card.challenge.creatorUserId || canModerateContent),
                  )
                  const friends = (
                    challengeFriendsByCreator.get(card.challenge.creatorUserId) ?? []
                  )
                    .filter((row) => !invitedIds.has(row.userId))
                    .map((row) => ({
                      userId: row.userId,
                      name: authorLabel(
                        commentAuthors.get(row.userId) ?? null,
                        row.userId,
                      ),
                    }))
                  const now = Date.now()
                  const open = !card.challenge.lockedAt && now < card.challenge.endsAt.getTime()
                  return (
                    <ChallengePostActions
                      challengeId={card.challenge.id}
                      entries={card.entries.map((entry) => ({
                        id: entry.id,
                        userId: entry.userId,
                        name: authorLabel(
                          commentAuthors.get(entry.userId) ?? null,
                          entry.userId,
                        ),
                        status: entry.status,
                        mediaId: entry.mediaId,
                        likeCount: likeCounts.get(entry.id) ?? 0,
                        isCreator: entry.isCreator,
                      }))}
                      friends={friends}
                      viewerEntryStatus={viewerEntry?.status ?? null}
                      canInvite={canInvite}
                      canAccept={Boolean(
                        viewerEntry?.status === 'invited' &&
                          open &&
                          (!viewerEntry.acceptDeadlineAt ||
                            now <= viewerEntry.acceptDeadlineAt.getTime()),
                      )}
                      canDecline={Boolean(viewerEntry?.status === 'invited' && open)}
                      canSubmit={Boolean(
                        viewerEntry?.status === 'accepted' &&
                          open &&
                          (!viewerEntry.uploadDeadlineAt ||
                            now <= viewerEntry.uploadDeadlineAt.getTime()),
                      )}
                      canLike={Boolean(
                        viewerId &&
                          open &&
                          !card.entries.some((entry) => entry.userId === viewerId),
                      )}
                      viewerLikeEntryId={viewerLike?.entryId ?? null}
                      locked={!open}
                      allowPostVideo={pack.settings.allowPostVideo}
                    />
                  )
                })()
              ) : null}
              {post.kind === 'poll' && post.pollOptions.length > 0 ? (
                <PollPostActions
                  postId={post.id}
                  options={post.pollOptions}
                  closed={Boolean(post.pollClosedAt)}
                  isAuthor={Boolean(viewerId && viewerId === post.authorUserId)}
                  viewerOptionId={
                    pollResultsByPostId.get(post.id)?.viewerOptionId ??
                    pollVotesByPostId?.get(post.id) ??
                    null
                  }
                  countsByOption={
                    pollResultsByPostId.get(post.id)?.countsByOption ?? {}
                  }
                />
              ) : null}
              {post.kind === 'checkin' && post.placeLabel ? (
                <p className="sf-social-feed-checkin">
                  <span className="layout-muted">Checked in at </span>
                  <strong>{post.placeLabel}</strong>
                  {post.mapsPinId ? (
                    <span className="layout-muted"> · map pin</span>
                  ) : null}
                </p>
              ) : null}
              {post.media.length > 0 ? (
                <FeedPostMedia
                  media={post.media}
                  authorName={name}
                  authorHref={profileHref}
                  authorAvatarSrc={avatarSrc}
                  createdAtLabel={compactTime(post.createdAt, justNow)}
                  createdAtIso={post.createdAt.toISOString()}
                  postHref={postHref}
                  bodyHtml={post.body}
                  postId={post.id}
                  postKind={post.kind}
                  sharedPostId={post.sharedPostId}
                  postAudience={post.audience}
                  postGroupId={post.groupId}
                  postAuthorUserId={post.authorUserId}
                  reactorNames={reactorNames}
                  sharers={cardSharers}
                  shareCount={cardShareCount}
                  comments={commentsByPost.get(post.id) ?? []}
                  reactions={reactions.filter(
                    (row) =>
                      (row.targetType === 'post' && row.targetId === post.id) ||
                      (row.targetType === 'comment' &&
                        (commentsByPost.get(post.id) ?? []).some(
                          (comment) => comment.id === row.targetId,
                        )),
                  )}
                  viewerUserId={viewerId}
                  canModerate={canModerateContent}
                  canHideGroupComment={canHideGroupComment}
                  mutedAuthorIds={mutedAuthorIds}
                  reactionKinds={pack.settings.enabledReactionKinds}
                  reactionIcons={reactionIcons}
                  reactionIconColors={reactionIconColors}
                  reactionIconImageUrls={reactionIconImageUrls}
                  showReactionLabels={pack.settings.showReactionLabels}
                  reactionIconSizePx={pack.settings.reactionIconSizePx}
                  reactionTrayHoverSizePx={pack.settings.reactionTrayHoverSizePx}
                  reactionTrayHoverEasing={pack.settings.reactionTrayHoverEasing}
                  allowComments={commentsAllowed}
                  allowCommentReactions={pack.settings.allowReactionsOnComments}
                  commentLengthLimit={pack.settings.commentLengthLimit}
                  showShare={showShare}
                />
              ) : null}
              <PostConversation
                postId={post.id}
                postKind={post.kind}
                sharedPostId={post.sharedPostId}
                postAudience={post.audience}
                postGroupId={post.groupId}
                postAuthorUserId={post.authorUserId}
                reactorNames={reactorNames}
                sharers={cardSharers}
                shareCount={cardShareCount}
                comments={commentsByPost.get(post.id) ?? []}
                reactions={reactions.filter(
                  (row) =>
                    (row.targetType === 'post' && row.targetId === post.id) ||
                    (row.targetType === 'comment' &&
                      (commentsByPost.get(post.id) ?? []).some((comment) => comment.id === row.targetId)),
                )}
                viewerUserId={viewerId}
                canModerate={canModerateContent}
                canHideGroupComment={canHideGroupComment}
                mutedAuthorIds={mutedAuthorIds}
                reactionKinds={pack.settings.enabledReactionKinds}
                reactionIcons={reactionIcons}
                reactionIconColors={reactionIconColors}
                reactionIconImageUrls={reactionIconImageUrls}
                showReactionLabels={pack.settings.showReactionLabels}
                reactionIconSizePx={pack.settings.reactionIconSizePx}
                reactionTrayHoverSizePx={pack.settings.reactionTrayHoverSizePx}
                reactionTrayHoverEasing={pack.settings.reactionTrayHoverEasing}
                allowComments={commentsAllowed}
                allowCommentReactions={pack.settings.allowReactionsOnComments}
                commentLengthLimit={pack.settings.commentLengthLimit}
                showShare={showShare}
                commentsExpanded={commentsExpanded}
                enabledReportReasons={pack.settings.enabledReportReasons}
              />
            </div>
          </>
        )
        const managed = showOptions && viewerId ? (
          <PostManageProvider
            postId={post.id}
            body={post.body}
            viewerUserId={viewerId}
            authorUserId={post.authorUserId}
            authorName={name}
            canModerate={canModerateContent}
            canHideGroupWall={canHideGroupWall}
            isMuted={mutedAuthorIds.has(post.authorUserId)}
            enabledReportReasons={pack.settings.enabledReportReasons}
          >
            {card}
          </PostManageProvider>
        ) : (
          card
        )
        return (
          <li key={post.id} className="sf-social-feed-item">
            {showOptions ? (
              <QuietPostShell postId={post.id}>{managed}</QuietPostShell>
            ) : (
              managed
            )}
          </li>
        )
      })}
    </ul>
    </SocialEmojiInsertProvider>
  )
}
