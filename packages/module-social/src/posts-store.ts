/**
 * product:social post persistence (sf_social_posts + sf_social_post_media).
 * Text / media posts and canViewPost helpers that load friendship / row state.
 */

import 'server-only'

import { and, asc, desc, eq, inArray } from 'drizzle-orm'

import { db } from '@/core/db'
import { isPrivateFormMedia } from '@/core/media/privacy'
import { findMediaById, memberOwnsMedia } from '@/modules/media/api.server'

import { areBlocked, areFriends } from './friends-store'
import { getMemberBannedAt, isMemberAccountHidden } from './members-store'
import { viewerMayModerateSocialContent } from './staff-grant'
import {
  albumOwnerMediaAccess,
  canViewPost,
  filterPostsVisibleToViewer,
  createPostRecord,
  decideApproveGroupHold,
  decideApprovePendingPost,
  decideDeletePost,
  decideEditPost,
  decideHideGroupWallPost,
  decideRejectGroupHold,
  decideRejectPendingPost,
  decideRestoreGroupModeratorHide,
  decideSetPostAudience,
  decideStaffHidePost,
  groupDocumentMediaAccess,
  isPostAudience,
  isPostMediaRole,
  mediaAccessLevelFromFacts,
  resolvePostPermalink,
  storyMediaAccess,
  toPostRecord,
  type CanViewPostContext,
  type CreatePostInput,
  type DeletePostInput,
  type EditPostInput,
  type MediaAccessLevel,
  type SetPostAudienceInput,
  type MediaResolveResult,
  type PermalinkResult,
  type PostDeleteResult,
  type PostMediaAttachment,
  type PostMutationResult,
  type PostRecord,
  type ReviewGroupHoldInput,
  type ReviewPendingPostInput,
  type StaffHidePostInput,
} from './posts'
import {
  sfSocialActivities,
  sfSocialAlbumItems,
  sfSocialAlbums,
  sfSocialChallengeEntries,
  sfSocialChallengeLikes,
  sfSocialChallenges,
  sfSocialComments,
  sfSocialConversations,
  sfSocialGroupDocuments,
  sfSocialMentions,
  sfSocialPollVotes,
  sfSocialPostMedia,
  sfSocialPostTags,
  sfSocialPosts,
  sfSocialReactions,
  sfSocialSaves,
  sfSocialPostHides,
  sfSocialStories,
} from '@/modules/social/schema'

async function resolveMediaMeta(mediaId: string): Promise<MediaResolveResult | null> {
  const doc = await findMediaById(mediaId)
  if (!doc) return null
  return { mediaId: doc.id, mimeType: doc.mimeType ?? null }
}

/**
 * Media door for this member: must exist and be owned via memberOwnsMedia.
 * Not owned / not found → null → createPostRecord refuses with unknown_media.
 */
async function resolveMediaMetaForMember(
  authorUserId: string,
  mediaId: string,
): Promise<MediaResolveResult | null> {
  if (!(await memberOwnsMedia(authorUserId, mediaId))) return null
  return resolveMediaMeta(mediaId)
}

/**
 * Current access level for each mediaId: private form media → only_me, else the
 * narrowest Social post / album / story / group-document bind. Pure combine is
 * mediaAccessLevelFromFacts — this only loads facts.
 */
export async function resolveMediaAccessLevels(
  mediaIds: string[],
): Promise<Map<string, MediaAccessLevel>> {
  const out = new Map<string, MediaAccessLevel>()
  const ids = [...new Set(mediaIds.map((id) => id.trim()).filter(Boolean))]
  if (ids.length === 0) return out

  const privateById = new Map<string, boolean>()
  for (const id of ids) {
    const doc = await findMediaById(id)
    privateById.set(
      id,
      doc
        ? isPrivateFormMedia({ folder: doc.folder, private: doc.private })
        : false,
    )
  }

  const bindsById = new Map<string, MediaAccessLevel[]>()
  const pushBind = (mediaId: string, bind: MediaAccessLevel) => {
    const list = bindsById.get(mediaId) ?? []
    list.push(bind)
    bindsById.set(mediaId, list)
  }

  try {
    const postRows = await db
      .select({
        mediaId: sfSocialPostMedia.mediaId,
        audience: sfSocialPosts.audience,
        groupId: sfSocialPosts.groupId,
      })
      .from(sfSocialPostMedia)
      .innerJoin(sfSocialPosts, eq(sfSocialPostMedia.postId, sfSocialPosts.id))
      .where(inArray(sfSocialPostMedia.mediaId, ids))
    for (const row of postRows) {
      if (!isPostAudience(row.audience)) continue
      pushBind(row.mediaId, {
        audience: row.audience,
        groupId: row.groupId,
      })
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (!/sf_social_post|does not exist|relation/i.test(msg)) throw error
  }

  try {
    const storyRows = await db
      .select({ mediaId: sfSocialStories.mediaId })
      .from(sfSocialStories)
      .where(inArray(sfSocialStories.mediaId, ids))
    for (const row of storyRows) {
      pushBind(row.mediaId, storyMediaAccess())
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (!/sf_social_stories|does not exist|relation/i.test(msg)) throw error
  }

  try {
    const docRows = await db
      .select({
        mediaId: sfSocialGroupDocuments.mediaId,
        groupId: sfSocialGroupDocuments.groupId,
      })
      .from(sfSocialGroupDocuments)
      .where(inArray(sfSocialGroupDocuments.mediaId, ids))
    for (const row of docRows) {
      pushBind(row.mediaId, groupDocumentMediaAccess(row.groupId))
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (!/sf_social_group_documents|does not exist|relation/i.test(msg)) throw error
  }

  try {
    const albumItemRows = await db
      .select({
        mediaId: sfSocialAlbumItems.mediaId,
        ownerType: sfSocialAlbums.ownerType,
        ownerId: sfSocialAlbums.ownerId,
      })
      .from(sfSocialAlbumItems)
      .innerJoin(sfSocialAlbums, eq(sfSocialAlbumItems.albumId, sfSocialAlbums.id))
      .where(inArray(sfSocialAlbumItems.mediaId, ids))
    for (const row of albumItemRows) {
      if (row.ownerType !== 'user' && row.ownerType !== 'group' && row.ownerType !== 'page') {
        continue
      }
      pushBind(row.mediaId, albumOwnerMediaAccess(row.ownerType, row.ownerId))
    }

    const coverRows = await db
      .select({
        mediaId: sfSocialAlbums.coverMediaId,
        ownerType: sfSocialAlbums.ownerType,
        ownerId: sfSocialAlbums.ownerId,
      })
      .from(sfSocialAlbums)
      .where(inArray(sfSocialAlbums.coverMediaId, ids))
    for (const row of coverRows) {
      const mediaId = row.mediaId?.trim()
      if (!mediaId) continue
      if (row.ownerType !== 'user' && row.ownerType !== 'group' && row.ownerType !== 'page') {
        continue
      }
      pushBind(mediaId, albumOwnerMediaAccess(row.ownerType, row.ownerId))
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (!/sf_social_album|does not exist|relation/i.test(msg)) throw error
  }

  for (const id of ids) {
    out.set(
      id,
      mediaAccessLevelFromFacts({
        isPrivateForm: privateById.get(id) === true,
        binds: bindsById.get(id) ?? [],
      }),
    )
  }
  return out
}

function mapMediaRow(row: typeof sfSocialPostMedia.$inferSelect): PostMediaAttachment | null {
  if (!isPostMediaRole(row.role)) return null
  return {
    mediaId: row.mediaId,
    role: row.role,
    sortOrder: row.sortOrder,
    mimeType: row.mimeType ?? null,
  }
}

function mapPostRow(
  row: typeof sfSocialPosts.$inferSelect,
  media: PostMediaAttachment[] = [],
): PostRecord | null {
  return toPostRecord(row, media)
}

async function listMediaForPosts(
  postIds: string[],
): Promise<Map<string, PostMediaAttachment[]>> {
  const out = new Map<string, PostMediaAttachment[]>()
  if (postIds.length === 0) return out
  try {
    const rows = await db
      .select()
      .from(sfSocialPostMedia)
      .where(inArray(sfSocialPostMedia.postId, postIds))
      .orderBy(asc(sfSocialPostMedia.sortOrder), asc(sfSocialPostMedia.createdAt))
    for (const row of rows) {
      const attachment = mapMediaRow(row)
      if (!attachment) continue
      const list = out.get(row.postId) ?? []
      list.push(attachment)
      out.set(row.postId, list)
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_post_media|does not exist|relation/i.test(msg)) return out
    throw error
  }
  return out
}

export async function hydratePostsMedia(posts: PostRecord[]): Promise<PostRecord[]> {
  if (posts.length === 0) return posts
  const byPost = await listMediaForPosts(posts.map((p) => p.id))
  return posts.map((post) => ({
    ...post,
    media: byPost.get(post.id) ?? post.media ?? [],
  }))
}

export async function findPost(postId: string): Promise<PostRecord | null> {
  const id = postId.trim()
  if (!id) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialPosts)
      .where(eq(sfSocialPosts.id, id))
      .limit(1)
    if (!rows[0]) return null
    const byPost = await listMediaForPosts([id])
    return mapPostRow(rows[0], byPost.get(id) ?? [])
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

export async function createPost(input: CreatePostInput): Promise<PostMutationResult> {
  // Pre-resolve so createPostRecord stays sync (unit tests inject a fake resolve).
  // Media door: unknown or not readable for this member → null → unknown_media.
  // Banned author → banned (slice 9b).
  const authorUserId = input.authorUserId.trim()
  const authorBannedAt = authorUserId ? await getMemberBannedAt(authorUserId) : null
  const cache = new Map<string, MediaResolveResult | null>()
  const mediaIds: string[] = []
  for (const raw of input.mediaIds ?? []) {
    const id = raw.trim()
    if (!id || cache.has(id)) continue
    mediaIds.push(id)
    cache.set(
      id,
      authorUserId ? await resolveMediaMetaForMember(authorUserId, id) : null,
    )
  }
  const accessLevels = await resolveMediaAccessLevels(mediaIds)

  const { loadSocialModuleSettings } = await import('./settings')
  const { isComposerPostKindEnabled } = await import('./pack-settings')
  const pack = await loadSocialModuleSettings()
  const decided = createPostRecord(input, {
    resolveMedia: (mediaId) => cache.get(mediaId) ?? null,
    mediaAccessLevel: (mediaId) => accessLevels.get(mediaId.trim()),
    authorBannedAt,
    isKindEnabled: (kind) => isComposerPostKindEnabled(kind, pack.settings),
    holdForStaffReview: pack.settings.holdNewPostsForReview,
    blockedWords: pack.settings.blockedWords,
    maxImagesPerPost: pack.settings.maxImagesPerPost,
    allowPostVideo: pack.settings.allowPostVideo,
  })
  if (!decided.ok) return decided

  let next = decided.post
  if (next.audience === 'group' && next.groupId) {
    const { findGroup, findGroupMembership } = await import('./groups-store')
    const { decideGroupWallWrite } = await import('./groups')
    const { viewerMayModerateSocialContent } = await import('./staff-grant')
    const [membership, group, staffCanManage] = await Promise.all([
      findGroupMembership(next.groupId, next.authorUserId),
      findGroup(next.groupId),
      viewerMayModerateSocialContent(next.authorUserId),
    ])
    const policy = decideGroupWallWrite(membership, group, next.authorUserId, {
      staffCanManage,
    })
    if (!policy.ok) return { ok: false, reason: policy.reason }
    next = { ...next, groupHold: policy.hold }
  }
  await db.transaction(async (tx) => {
    await tx.insert(sfSocialPosts).values({
      id: next.id,
      authorUserId: next.authorUserId,
      body: next.body,
      kind: next.kind,
      audience: next.audience,
      groupId: next.groupId,
      pageId: next.pageId,
      sharedPostId: next.sharedPostId,
      linkUrl: next.linkUrl,
      linkTitle: next.linkTitle,
      linkDescription: next.linkDescription,
      linkImageUrl: next.linkImageUrl,
      pollOptions: next.pollOptions,
      pollClosedAt: next.pollClosedAt,
      placeLabel: next.placeLabel,
      mapsPinId: next.mapsPinId,
      placeLat: next.placeLat,
      placeLng: next.placeLng,
      staffHidden: next.staffHidden,
      pendingReview: next.pendingReview,
      groupHold: next.groupHold,
      groupModeratorHidden: next.groupModeratorHidden,
      isAnnouncement: next.isAnnouncement,
      isSticky: next.isSticky,
      editedAt: next.editedAt,
      extensions: next.extensions,
      createdAt: next.createdAt,
      updatedAt: next.updatedAt,
    })
    if (next.media.length > 0) {
      await tx.insert(sfSocialPostMedia).values(
        next.media.map((row) => ({
          id: crypto.randomUUID(),
          postId: next.id,
          mediaId: row.mediaId,
          mimeType: row.mimeType,
          role: row.role,
          sortOrder: row.sortOrder,
          createdAt: next.createdAt,
        })),
      )
    }
  })
  try {
    const { syncPostMentionsAndTags } = await import('./mentions-tags-saves-store')
    await syncPostMentionsAndTags(next.id, next.authorUserId, next.body)
  } catch {
    // Soft-fail — post row stays; tags/mentions can be repaired on edit.
  }
  return { ok: true, post: next }
}

/**
 * Resolve viewer facts that live outside the post row.
 * Group membership comes from sf_social_group_members (slice 13).
 * Page liker / admin come from sf_social_page_likes / sf_social_page_admins (slice 15).
 * Share cards pass this into resolveShareCard so read-time omit uses canViewPost.
 */
export async function loadCanViewPostContext(
  viewerUserId: string | null,
  post: PostRecord,
  extras?: Partial<
    Pick<
      CanViewPostContext,
      | 'authorHidden'
      | 'isGroupMember'
      | 'isPageLiker'
      | 'isPageAdmin'
      | 'canManagePosts'
      | 'guestCanReadPublic'
      | 'hostCanView'
      | 'isGroupModerator'
    >
  >,
): Promise<CanViewPostContext> {
  const viewer = viewerUserId?.trim() || null
  const author = post.authorUserId
  const { isUserActiveGroupMember, isUserGroupModerator } = await import(
    './groups-store'
  )
  const { isUserPageAdmin, isUserPageLiker } = await import('./pages-store')
  const [
    friends,
    blocked,
    socialHidden,
    isGroupMember,
    isGroupModerator,
    isPageLiker,
    isPageAdmin,
  ] = await Promise.all([
      viewer && viewer !== author ? areFriends(viewer, author) : Promise.resolve(false),
      viewer && viewer !== author ? areBlocked(viewer, author) : Promise.resolve(false),
      extras?.authorHidden !== undefined
        ? Promise.resolve(extras.authorHidden)
        : viewer === author
          ? Promise.resolve(false)
          : // Synthetic host authors are never account-hidden.
            author.startsWith('host:')
            ? Promise.resolve(false)
            : isMemberAccountHidden(author),
      extras?.isGroupMember !== undefined
        ? Promise.resolve(extras.isGroupMember)
        : viewer && post.groupId
          ? isUserActiveGroupMember({ userId: viewer, groupId: post.groupId })
          : Promise.resolve(false),
      extras?.isGroupModerator !== undefined
        ? Promise.resolve(extras.isGroupModerator)
        : viewer && post.groupId
          ? isUserGroupModerator(viewer, post.groupId)
          : Promise.resolve(false),
      extras?.isPageLiker !== undefined
        ? Promise.resolve(extras.isPageLiker)
        : viewer && post.pageId
          ? isUserPageLiker(viewer, post.pageId)
          : Promise.resolve(false),
      extras?.isPageAdmin !== undefined
        ? Promise.resolve(extras.isPageAdmin)
        : viewer && post.pageId
          ? isUserPageAdmin({ userId: viewer, pageId: post.pageId })
          : Promise.resolve(false),
    ])

  let guestCanReadPublic = extras?.guestCanReadPublic
  if (guestCanReadPublic === undefined && !viewer) {
    try {
      const { loadSocialModuleSettings } = await import('./settings')
      const { effectiveGuestCanReadPublic } = await import('./pack-settings')
      const pack = await loadSocialModuleSettings()
      guestCanReadPublic = effectiveGuestCanReadPublic(pack.settings)
    } catch {
      guestCanReadPublic = true
    }
  }

  const canManagePosts =
    extras?.canManagePosts ??
    (viewer ? await viewerMayModerateSocialContent(viewer) : false)

  let hostCanView = extras?.hostCanView
  if (hostCanView === undefined && post.kind === 'conversation') {
    try {
      const { findConversationByPostId } = await import('./host-conversation-store')
      const { resolveHostConversationCanView } = await import('./host-resolve')
      const conversation = await findConversationByPostId(post.id)
      hostCanView = conversation
        ? await resolveHostConversationCanView(conversation, viewer)
        : false
    } catch {
      hostCanView = false
    }
  }

  return {
    viewerUserId: viewer,
    areFriends: friends,
    isBlocked: blocked,
    authorHidden: socialHidden,
    isGroupMember,
    isGroupModerator,
    isPageLiker,
    isPageAdmin,
    canManagePosts,
    guestCanReadPublic: guestCanReadPublic ?? true,
    hostCanView,
  }
}

/** Resolve viewer facts, then run canViewPost. */
export async function canViewerSeePost(
  viewerUserId: string | null,
  post: PostRecord,
  extras?: Parameters<typeof loadCanViewPostContext>[2],
): Promise<boolean> {
  return canViewPost(post, await loadCanViewPostContext(viewerUserId, post, extras))
}

export type WallViewFacts = {
  isGroupMember?: boolean
  isGroupModerator?: boolean
  isPageLiker?: boolean
  isPageAdmin?: boolean
  canManagePosts?: boolean
}

/**
 * Drop wall posts `canViewPost` denies for this viewer.
 * Candidate rows may be loaded first; the wall renders only the kept posts.
 */
export async function filterWallPostsForViewer(
  viewerUserId: string | null,
  posts: readonly PostRecord[],
  facts?: WallViewFacts,
): Promise<PostRecord[]> {
  if (posts.length === 0) return []
  const viewer = viewerUserId?.trim() || null
  const { listAcceptedFriendIds } = await import('./feed-store')
  const { listBlockedPeerIds } = await import('./people-store')
  const { listSocialHiddenUserIds } = await import('./members-store')
  const [friendIds, blockedPeerIds, hiddenAuthorIds, canManagePosts] =
    await Promise.all([
      viewer ? listAcceptedFriendIds(viewer) : Promise.resolve([] as string[]),
      viewer ? listBlockedPeerIds(viewer) : Promise.resolve(new Set<string>()),
      listSocialHiddenUserIds(),
      facts?.canManagePosts !== undefined
        ? Promise.resolve(facts.canManagePosts)
        : viewer
          ? viewerMayModerateSocialContent(viewer)
          : Promise.resolve(false),
    ])
  const friendSet = new Set(friendIds)
  return filterPostsVisibleToViewer(posts, (post) => {
    const author = post.authorUserId
    const self = Boolean(viewer) && viewer === author
    return {
      viewerUserId: viewer,
      areFriends: Boolean(viewer) && !self && friendSet.has(author),
      isBlocked: Boolean(viewer) && !self && blockedPeerIds.has(author),
      authorHidden: self ? false : hiddenAuthorIds.has(author),
      isGroupMember: facts?.isGroupMember === true,
      isGroupModerator: facts?.isGroupModerator === true,
      isPageLiker: facts?.isPageLiker === true,
      isPageAdmin: facts?.isPageAdmin === true,
      canManagePosts,
    }
  })
}

/** Blocked peers of the viewer, plus Social account-hidden member ids. */
export async function loadBlockedAndHiddenMemberIds(
  viewerUserId: string | null,
): Promise<{
  blockedPeerIds: Set<string>
  hiddenAuthorIds: Set<string>
}> {
  const viewer = viewerUserId?.trim() || null
  const { listBlockedPeerIds } = await import('./people-store')
  const { listSocialHiddenUserIds } = await import('./members-store')
  const [blockedPeerIds, hiddenAuthorIds] = await Promise.all([
    viewer ? listBlockedPeerIds(viewer) : Promise.resolve(new Set<string>()),
    listSocialHiddenUserIds(),
  ])
  return { blockedPeerIds, hiddenAuthorIds }
}

/**
 * Keep posts `canViewPost` allows for this viewer.
 * Share engagement uses this so a private, blocked-author, or hidden-author
 * share stays off the list. Group and page facts are resolved per post.
 */
export async function filterPostsForEngagementViewer(
  viewerUserId: string | null,
  posts: readonly PostRecord[],
): Promise<PostRecord[]> {
  if (posts.length === 0) return []
  const viewer = viewerUserId?.trim() || null
  const { listAcceptedFriendIds } = await import('./feed-store')
  const { listActiveMemberGroupIds, listModeratorGroupIds } = await import(
    './groups-store'
  )
  const { listAdminPageIds, listLikedPageIds } = await import('./pages-store')
  const [
    { blockedPeerIds, hiddenAuthorIds },
    friendIds,
    memberGroupIds,
    moderatorGroupIds,
    likedPageIds,
    adminPageIds,
    canManagePosts,
  ] = await Promise.all([
    loadBlockedAndHiddenMemberIds(viewer),
    viewer ? listAcceptedFriendIds(viewer) : Promise.resolve([] as string[]),
    viewer ? listActiveMemberGroupIds(viewer) : Promise.resolve([] as string[]),
    viewer ? listModeratorGroupIds(viewer) : Promise.resolve([] as string[]),
    viewer ? listLikedPageIds(viewer) : Promise.resolve([] as string[]),
    viewer ? listAdminPageIds(viewer) : Promise.resolve([] as string[]),
    viewer ? viewerMayModerateSocialContent(viewer) : Promise.resolve(false),
  ])

  let guestCanReadPublic = true
  if (!viewer) {
    try {
      const { loadSocialModuleSettings } = await import('./settings')
      const { effectiveGuestCanReadPublic } = await import('./pack-settings')
      const pack = await loadSocialModuleSettings()
      guestCanReadPublic = effectiveGuestCanReadPublic(pack.settings)
    } catch {
      guestCanReadPublic = true
    }
  }

  const friendSet = new Set(friendIds)
  const memberGroupSet = new Set(memberGroupIds)
  const moderatorGroupSet = new Set(moderatorGroupIds)
  const likedPageSet = new Set(likedPageIds)
  const adminPageSet = new Set(adminPageIds)
  return filterPostsVisibleToViewer(posts, (post) => {
    const author = post.authorUserId
    const self = Boolean(viewer) && viewer === author
    const groupId = post.groupId?.trim() || ''
    const pageId = post.pageId?.trim() || ''
    return {
      viewerUserId: viewer,
      areFriends: Boolean(viewer) && !self && friendSet.has(author),
      isBlocked: Boolean(viewer) && !self && blockedPeerIds.has(author),
      authorHidden: self ? false : hiddenAuthorIds.has(author),
      isGroupMember: Boolean(groupId) && memberGroupSet.has(groupId),
      isGroupModerator: Boolean(groupId) && moderatorGroupSet.has(groupId),
      isPageLiker: Boolean(pageId) && likedPageSet.has(pageId),
      isPageAdmin: Boolean(pageId) && adminPageSet.has(pageId),
      canManagePosts,
      guestCanReadPublic,
    }
  })
}

export async function getPostPermalink(
  viewerUserId: string | null,
  postId: string,
  extras?: Parameters<typeof canViewerSeePost>[2],
): Promise<PermalinkResult> {
  const post = await findPost(postId)
  if (!post) return { ok: false, reason: 'not_found' }
  const viewer = viewerUserId?.trim() || null
  const author = post.authorUserId
  const { isUserActiveGroupMember, isUserGroupModerator } = await import(
    './groups-store'
  )
  const { isUserPageAdmin, isUserPageLiker } = await import('./pages-store')
  const [
    friends,
    blocked,
    socialHidden,
    isGroupMember,
    isGroupModerator,
    isPageLiker,
    isPageAdmin,
  ] = await Promise.all([
      viewer && viewer !== author ? areFriends(viewer, author) : Promise.resolve(false),
      viewer && viewer !== author ? areBlocked(viewer, author) : Promise.resolve(false),
      extras?.authorHidden !== undefined
        ? Promise.resolve(extras.authorHidden)
        : viewer === author
          ? Promise.resolve(false)
          : isMemberAccountHidden(author),
      extras?.isGroupMember !== undefined
        ? Promise.resolve(extras.isGroupMember)
        : viewer && post.groupId
          ? isUserActiveGroupMember({ userId: viewer, groupId: post.groupId })
          : Promise.resolve(false),
      extras?.isGroupModerator !== undefined
        ? Promise.resolve(extras.isGroupModerator)
        : viewer && post.groupId
          ? isUserGroupModerator(viewer, post.groupId)
          : Promise.resolve(false),
      extras?.isPageLiker !== undefined
        ? Promise.resolve(extras.isPageLiker)
        : viewer && post.pageId
          ? isUserPageLiker(viewer, post.pageId)
          : Promise.resolve(false),
      extras?.isPageAdmin !== undefined
        ? Promise.resolve(extras.isPageAdmin)
        : viewer && post.pageId
          ? isUserPageAdmin({ userId: viewer, pageId: post.pageId })
          : Promise.resolve(false),
    ])
  const canManagePosts =
    extras?.canManagePosts ??
    (viewer ? await viewerMayModerateSocialContent(viewer) : false)

  let guestCanReadPublic = extras?.guestCanReadPublic
  if (guestCanReadPublic === undefined && !viewer) {
    try {
      const { loadSocialModuleSettings } = await import('./settings')
      const { effectiveGuestCanReadPublic } = await import('./pack-settings')
      const pack = await loadSocialModuleSettings()
      guestCanReadPublic = effectiveGuestCanReadPublic(pack.settings)
    } catch {
      guestCanReadPublic = true
    }
  }

  return resolvePostPermalink(post, {
    viewerUserId: viewer,
    areFriends: friends,
    isBlocked: blocked,
    authorHidden: socialHidden,
    isGroupMember,
    isGroupModerator,
    isPageLiker,
    isPageAdmin,
    canManagePosts,
    guestCanReadPublic: guestCanReadPublic ?? true,
  })
}

/** Change audience. Author, or Social staff with canManagePosts. Body/editedAt stay. */
export async function setPostAudience(
  input: SetPostAudienceInput,
  gates?: { canManagePosts?: boolean },
): Promise<PostMutationResult> {
  const current = await findPost(input.postId)
  const accessLevels =
    current && current.media.length > 0
      ? await resolveMediaAccessLevels(current.media.map((row) => row.mediaId))
      : new Map<string, MediaAccessLevel>()
  const result = decideSetPostAudience(current, input, {
    canManagePosts: gates?.canManagePosts,
    mediaAccessLevel: (mediaId) => accessLevels.get(mediaId.trim()),
  })
  if (!result.ok) return result
  const next = result.post
  try {
    await db
      .update(sfSocialPosts)
      .set({
        audience: next.audience,
        groupId: next.groupId,
        updatedAt: next.updatedAt,
      })
      .where(eq(sfSocialPosts.id, next.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  const stored = await findPost(next.id)
  return stored ? { ok: true, post: stored } : { ok: true, post: next }
}

/** Body edit. Author, or Social staff with canManagePosts. */
export async function editPost(
  input: EditPostInput,
  gates?: { canManagePosts?: boolean },
): Promise<PostMutationResult> {
  const current = await findPost(input.postId)
  const actorUserId = input.actorUserId.trim()
  const actorBannedAt = actorUserId ? await getMemberBannedAt(actorUserId) : null
  const { loadSocialModuleSettings } = await import('./settings')
  const pack = await loadSocialModuleSettings()
  const result = decideEditPost(current, input, {
    canManagePosts: gates?.canManagePosts,
    actorBannedAt,
    blockedWords: pack.settings.blockedWords,
  })
  if (!result.ok) return result

  const next = result.post
  try {
    await db
      .update(sfSocialPosts)
      .set({
        body: next.body,
        editedAt: next.editedAt,
        updatedAt: next.updatedAt,
      })
      .where(eq(sfSocialPosts.id, next.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  try {
    const { syncPostMentionsAndTags } = await import('./mentions-tags-saves-store')
    await syncPostMentionsAndTags(next.id, next.authorUserId, next.body)
  } catch {
    // Soft-fail — body edit stays.
  }

  const stored = await findPost(next.id)
  return stored ? { ok: true, post: stored } : { ok: true, post: next }
}

/**
 * Delete. Author, or Social staff with canManagePosts.
 * Same transaction removes comments and their reactions, post reactions,
 * media binds, activity cards, tags, mentions, saves, poll votes, hides,
 * challenge rows, conversation anchors, and share posts that point at this
 * post (sharedPostId). Report rows are kept (queue shows the post as deleted).
 */
export async function deletePost(
  input: DeletePostInput,
  gates?: { canManagePosts?: boolean; isGroupModerator?: boolean },
): Promise<PostDeleteResult> {
  const current = await findPost(input.postId)
  const result = decideDeletePost(current, input, {
    canManagePosts: gates?.canManagePosts,
    isGroupModerator: gates?.isGroupModerator,
  })
  if (!result.ok) return result

  const postId = result.postId
  try {
    await db.transaction(async (tx) => {
      const shareRows = await tx
        .select({ id: sfSocialPosts.id })
        .from(sfSocialPosts)
        .where(eq(sfSocialPosts.sharedPostId, postId))
      const shareIds = shareRows.map((row) => row.id)
      const cascadeIds = [postId, ...shareIds]

      const commentRows = await tx
        .select({ id: sfSocialComments.id })
        .from(sfSocialComments)
        .where(inArray(sfSocialComments.postId, cascadeIds))
      const commentIds = commentRows.map((row) => row.id)
      if (commentIds.length > 0) {
        await tx
          .delete(sfSocialReactions)
          .where(
            and(
              eq(sfSocialReactions.targetType, 'comment'),
              inArray(sfSocialReactions.targetId, commentIds),
            ),
          )
      }
      await tx.delete(sfSocialComments).where(inArray(sfSocialComments.postId, cascadeIds))
      await tx
        .delete(sfSocialReactions)
        .where(
          and(
            eq(sfSocialReactions.targetType, 'post'),
            inArray(sfSocialReactions.targetId, cascadeIds),
          ),
        )
      await tx
        .delete(sfSocialPostMedia)
        .where(inArray(sfSocialPostMedia.postId, cascadeIds))
      await tx
        .delete(sfSocialActivities)
        .where(inArray(sfSocialActivities.postId, cascadeIds))
      await tx.delete(sfSocialPostTags).where(inArray(sfSocialPostTags.postId, cascadeIds))
      await tx.delete(sfSocialMentions).where(inArray(sfSocialMentions.postId, cascadeIds))
      await tx.delete(sfSocialSaves).where(inArray(sfSocialSaves.postId, cascadeIds))
      await tx
        .delete(sfSocialPollVotes)
        .where(inArray(sfSocialPollVotes.postId, cascadeIds))
      await tx
        .delete(sfSocialPostHides)
        .where(inArray(sfSocialPostHides.postId, cascadeIds))
      const challengeRows = await tx
        .select({ id: sfSocialChallenges.id })
        .from(sfSocialChallenges)
        .where(inArray(sfSocialChallenges.postId, cascadeIds))
      const challengeIds = challengeRows.map((row) => row.id)
      if (challengeIds.length > 0) {
        await tx
          .delete(sfSocialChallengeLikes)
          .where(inArray(sfSocialChallengeLikes.challengeId, challengeIds))
        await tx
          .delete(sfSocialChallengeEntries)
          .where(inArray(sfSocialChallengeEntries.challengeId, challengeIds))
        await tx
          .delete(sfSocialChallenges)
          .where(inArray(sfSocialChallenges.id, challengeIds))
      }
      await tx
        .delete(sfSocialConversations)
        .where(inArray(sfSocialConversations.postId, cascadeIds))
      if (shareIds.length > 0) {
        await tx.delete(sfSocialPosts).where(inArray(sfSocialPosts.id, shareIds))
      }
      await tx.delete(sfSocialPosts).where(eq(sfSocialPosts.id, postId))
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  return result
}

/** Staff-hidden posts for the People admin list. */
export async function listStaffHiddenPosts(opts?: {
  limit?: number
}): Promise<PostRecord[]> {
  const limit = Math.min(Math.max(opts?.limit ?? 100, 1), 500)
  try {
    const rows = await db
      .select()
      .from(sfSocialPosts)
      .where(eq(sfSocialPosts.staffHidden, true))
      .orderBy(desc(sfSocialPosts.updatedAt))
      .limit(limit)
    const posts = rows
      .map((row) => toPostRecord(row))
      .filter((post): post is NonNullable<typeof post> => post != null)
    return await hydratePostsMedia(posts)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

/** Posts waiting in the hold-new-posts-for-review queue. */
export async function listPendingReviewPosts(opts?: {
  limit?: number
}): Promise<PostRecord[]> {
  const limit = Math.min(Math.max(opts?.limit ?? 100, 1), 500)
  try {
    const rows = await db
      .select()
      .from(sfSocialPosts)
      .where(eq(sfSocialPosts.pendingReview, true))
      .orderBy(asc(sfSocialPosts.createdAt))
      .limit(limit)
    const posts = rows
      .map((row) => toPostRecord(row))
      .filter((post): post is NonNullable<typeof post> => post != null)
    return await hydratePostsMedia(posts)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

type SocialDbTx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * Staff hide / restore a post. Requires social.posts manage.
 * Pass `tx` to join an outer transaction (report resolve).
 */
export async function setPostStaffHidden(
  input: StaffHidePostInput,
  gates: { canManagePosts: boolean; tx?: SocialDbTx },
): Promise<PostMutationResult> {
  const current = await findPost(input.postId)
  const result = decideStaffHidePost(current, input, gates)
  if (!result.ok) return result

  const next = result.post
  const exec = gates.tx ?? db
  try {
    await exec
      .update(sfSocialPosts)
      .set({
        staffHidden: next.staffHidden,
        updatedAt: next.updatedAt,
      })
      .where(eq(sfSocialPosts.id, next.id))
  } catch (error) {
    if (gates.tx) throw error
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  if (gates.tx) return { ok: true, post: next }
  const stored = await findPost(next.id)
  return stored ? { ok: true, post: stored } : { ok: true, post: next }
}

/**
 * Approve a held post from the pending-review admin queue.
 */
export async function approvePendingPost(
  input: ReviewPendingPostInput,
  gates: { canManagePosts: boolean },
): Promise<PostMutationResult> {
  const current = await findPost(input.postId)
  const result = decideApprovePendingPost(current, input, gates)
  if (!result.ok) return result

  const next = result.post
  try {
    await db
      .update(sfSocialPosts)
      .set({
        pendingReview: next.pendingReview,
        updatedAt: next.updatedAt,
      })
      .where(eq(sfSocialPosts.id, next.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  const stored = await findPost(next.id)
  return stored ? { ok: true, post: stored } : { ok: true, post: next }
}

/**
 * Reject a held post: leave the pending queue as staff-hidden.
 */
export async function rejectPendingPost(
  input: ReviewPendingPostInput,
  gates: { canManagePosts: boolean },
): Promise<PostMutationResult> {
  const current = await findPost(input.postId)
  const result = decideRejectPendingPost(current, input, gates)
  if (!result.ok) return result

  const next = result.post
  try {
    await db
      .update(sfSocialPosts)
      .set({
        pendingReview: next.pendingReview,
        staffHidden: next.staffHidden,
        updatedAt: next.updatedAt,
      })
      .where(eq(sfSocialPosts.id, next.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  const stored = await findPost(next.id)
  return stored ? { ok: true, post: stored } : { ok: true, post: next }
}

async function persistGroupHoldPatch(
  next: PostRecord,
): Promise<PostMutationResult> {
  try {
    await db
      .update(sfSocialPosts)
      .set({
        groupHold: next.groupHold,
        groupModeratorHidden: next.groupModeratorHidden,
        updatedAt: next.updatedAt,
      })
      .where(eq(sfSocialPosts.id, next.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  const stored = await findPost(next.id)
  return stored ? { ok: true, post: stored } : { ok: true, post: next }
}

/** Approve a group hold. Does not clear pendingReview. */
export async function approveGroupHold(
  input: ReviewGroupHoldInput,
  gates: { isGroupModerator: boolean; canManagePosts: boolean },
): Promise<PostMutationResult> {
  const current = await findPost(input.postId)
  const result = decideApproveGroupHold(current, input, gates)
  if (!result.ok) return result
  return persistGroupHoldPatch(result.post)
}

/** Reject a group hold with a group-moderator hide. Does not set staffHidden. */
export async function rejectGroupHold(
  input: ReviewGroupHoldInput,
  gates: { isGroupModerator: boolean; canManagePosts: boolean },
): Promise<PostMutationResult> {
  const current = await findPost(input.postId)
  const result = decideRejectGroupHold(current, input, gates)
  if (!result.ok) return result
  return persistGroupHoldPatch(result.post)
}

/** Hide a live group wall post with a group-moderator hide. */
export async function hideGroupWallPost(
  input: ReviewGroupHoldInput,
  gates: { isGroupModerator: boolean; canManagePosts: boolean },
): Promise<PostMutationResult> {
  const current = await findPost(input.postId)
  const result = decideHideGroupWallPost(current, input, gates)
  if (!result.ok) return result
  return persistGroupHoldPatch(result.post)
}

/** Restore a group-moderator hide. Does not clear staffHidden. */
export async function restoreGroupModeratorHide(
  input: ReviewGroupHoldInput,
  gates: { isGroupModerator: boolean; canManagePosts: boolean },
): Promise<PostMutationResult> {
  const current = await findPost(input.postId)
  const result = decideRestoreGroupModeratorHide(current, input, gates)
  if (!result.ok) return result
  return persistGroupHoldPatch(result.post)
}
