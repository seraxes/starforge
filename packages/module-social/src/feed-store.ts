/**
 * product:social feed persistence — home feed, member wall, friends particle lists.
 *
 * Slice 7b: home feed applies a SQL visibility predicate that matches canViewPost,
 * then LIMIT — no over-fetch + drop (that shortens a page).
 */

import 'server-only'

import { and, desc, eq, inArray, isNotNull, isNull, ne, notInArray, or, sql } from 'drizzle-orm'

import { db } from '@/core/db'
import { listProfileDirectory } from '@/modules/profiles/api.server'

import { createdAtIdCursorSql } from './feed-cursor-sql'
import {
  listActiveMemberGroupIds,
  listModeratorGroupIds,
} from './groups-store'
import { listSocialHiddenUserIds } from './members-store'
import { listAdminPageIds, listLikedPageIds } from './pages-store'
import { listBlockedPeerIds } from './people-store'
import type { HomeFeedCursor } from './feed'
import { toPostRecord, type PostRecord } from './posts'
import { filterPostsForEngagementViewer, hydratePostsMedia } from './posts-store'
import {
  listHiddenPostIdsForViewer,
  listMutedAuthorIdsForViewer,
} from './quiet-store'
import { sfSocialFriendships, sfSocialPosts } from '@/modules/social/schema'
import { viewerMayModerateSocialContent } from './staff-grant'

function mapPostRow(row: typeof sfSocialPosts.$inferSelect): PostRecord | null {
  return toPostRecord(row)
}

function otherUserId(row: typeof sfSocialFriendships.$inferSelect, selfId: string): string {
  return row.requesterId === selfId ? row.addresseeId : row.requesterId
}

/** Accepted friend user ids for a member (unordered). */
export async function listAcceptedFriendIds(userId: string): Promise<string[]> {
  const self = userId.trim()
  if (!self) return []
  try {
    const rows = await db
      .select()
      .from(sfSocialFriendships)
      .where(
        and(
          eq(sfSocialFriendships.status, 'accepted'),
          or(
            eq(sfSocialFriendships.requesterId, self),
            eq(sfSocialFriendships.addresseeId, self),
          ),
        ),
      )
    return rows.map((row) => otherUserId(row, self)).filter(Boolean)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_friendships|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

/** Incoming pending friend requests for the addressee. */
export async function countIncomingFriendRequests(userId: string): Promise<number> {
  const self = userId.trim()
  if (!self) return 0
  try {
    const rows = await db
      .select({ id: sfSocialFriendships.id })
      .from(sfSocialFriendships)
      .where(
        and(
          eq(sfSocialFriendships.status, 'pending'),
          eq(sfSocialFriendships.addresseeId, self),
        ),
      )
    return rows.length
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_friendships|does not exist|relation/i.test(msg)) return 0
    throw error
  }
}

export type SocialFriendListItem = {
  userId: string
  friendshipId: string
}

/** Accepted friends for the social-friends particle (newest first). */
export async function listAcceptedFriends(
  userId: string,
  limit = 20,
): Promise<SocialFriendListItem[]> {
  const self = userId.trim()
  if (!self) return []
  const capped = Math.min(Math.max(1, Math.floor(limit)), 100)
  try {
    const rows = await db
      .select()
      .from(sfSocialFriendships)
      .where(
        and(
          eq(sfSocialFriendships.status, 'accepted'),
          or(
            eq(sfSocialFriendships.requesterId, self),
            eq(sfSocialFriendships.addresseeId, self),
          ),
        ),
      )
      .orderBy(desc(sfSocialFriendships.updatedAt))
      .limit(capped)
    return rows.map((row) => ({
      userId: otherUserId(row, self),
      friendshipId: row.id,
    }))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_friendships|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

/**
 * Hidden author ids: Profiles status hidden, or Social account hide (hiddenAt).
 * Profiles door only — not sf_profiles import.
 */
async function listHiddenAuthorIds(): Promise<Set<string>> {
  const [profileHidden, socialHidden] = await Promise.all([
    (async () => {
      try {
        const rows = await listProfileDirectory({ status: 'hidden', limit: 500 })
        return new Set(rows.map((row) => row.userId.trim()).filter(Boolean))
      } catch {
        return new Set<string>()
      }
    })(),
    listSocialHiddenUserIds(),
  ])
  for (const id of socialHidden) profileHidden.add(id)
  return profileHidden
}

/**
 * Rows strictly older than the cursor in createdAt desc, id desc.
 * Same total order as selectHomeFeedPageByPredicate.
 */
function homeFeedCursorSql(cursor: HomeFeedCursor | null | undefined) {
  return createdAtIdCursorSql(sfSocialPosts.createdAt, sfSocialPosts.id, cursor)
}

/**
 * Home friends feed for a signed-in viewer.
 * SQL predicate matches canViewPost for the audiences home feed queries, then LIMIT.
 * Optional cursor keeps rows strictly older than (createdAt desc, id desc).
 * Page size stays feedPageSize unless the caller passes limit.
 */
export async function listHomeFeedPosts(
  viewerUserId: string,
  opts?: { limit?: number; canManagePosts?: boolean; cursor?: HomeFeedCursor | null },
): Promise<PostRecord[]> {
  const viewer = viewerUserId.trim()
  if (!viewer) return []
  let defaultLimit = 50
  if (opts?.limit == null) {
    try {
      const { loadSocialModuleSettings } = await import('./settings')
      const pack = await loadSocialModuleSettings()
      defaultLimit = pack.settings.feedPageSize
    } catch {
      defaultLimit = 50
    }
  }
  const limit = Math.min(Math.max(1, Math.floor(opts?.limit ?? defaultLimit)), 100)
  const canManagePosts =
    opts?.canManagePosts ?? (await viewerMayModerateSocialContent(viewer))

  const [
    friendIds,
    blockedPeerIds,
    hiddenAuthorIds,
    memberGroupIds,
    moderatorGroupIds,
    likedPageIds,
    adminPageIds,
    hiddenPostIds,
    mutedAuthorIds,
  ] = await Promise.all([
    listAcceptedFriendIds(viewer),
    listBlockedPeerIds(viewer),
    listHiddenAuthorIds(),
    listActiveMemberGroupIds(viewer),
    listModeratorGroupIds(viewer),
    listLikedPageIds(viewer),
    listAdminPageIds(viewer),
    listHiddenPostIdsForViewer(viewer),
    listMutedAuthorIdsForViewer(viewer),
  ])

  // Friends whose posts can appear for this viewer (block / hidden / mute deny).
  const visibleFriendIds = friendIds.filter(
    (id) =>
      !blockedPeerIds.has(id) &&
      !hiddenAuthorIds.has(id) &&
      !mutedAuthorIds.has(id),
  )
  const hiddenList = [...hiddenAuthorIds]
  const blockedList = [...blockedPeerIds]
  const mutedList = [...mutedAuthorIds]
  const hiddenPostList = [...hiddenPostIds]
  const visiblePageIds = [...new Set([...likedPageIds, ...adminPageIds])]

  const staffOk = canManagePosts
    ? sql`true`
    : and(
        eq(sfSocialPosts.staffHidden, false),
        eq(sfSocialPosts.pendingReview, false),
      )

  const groupHoldClear = and(
    eq(sfSocialPosts.groupHold, false),
    eq(sfSocialPosts.groupModeratorHidden, false),
  )
  const groupHoldOk = canManagePosts
    ? sql`true`
    : moderatorGroupIds.length > 0
      ? or(
          and(staffOk, groupHoldClear),
          and(
            inArray(sfSocialPosts.groupId, moderatorGroupIds),
            eq(sfSocialPosts.staffHidden, false),
            or(
              eq(sfSocialPosts.groupHold, true),
              eq(sfSocialPosts.groupModeratorHidden, true),
            ),
          ),
        )
      : and(staffOk, groupHoldClear)

  const postNotHidden =
    hiddenPostList.length > 0
      ? notInArray(sfSocialPosts.id, hiddenPostList)
      : sql`true`
  const authorNotMuted =
    mutedList.length > 0
      ? notInArray(sfSocialPosts.authorUserId, mutedList)
      : sql`true`

  const friendVisible =
    visibleFriendIds.length > 0
      ? and(
          inArray(sfSocialPosts.authorUserId, visibleFriendIds),
          inArray(sfSocialPosts.audience, ['friends', 'public']),
          isNull(sfSocialPosts.pageId),
          staffOk,
          postNotHidden,
        )
      : sql`false`

  const authorNotBlocked =
    blockedList.length > 0
      ? notInArray(sfSocialPosts.authorUserId, blockedList)
      : sql`true`
  const authorNotHidden =
    hiddenList.length > 0
      ? notInArray(sfSocialPosts.authorUserId, hiddenList)
      : sql`true`

  const groupVisible =
    memberGroupIds.length > 0
      ? and(
          eq(sfSocialPosts.audience, 'group'),
          inArray(sfSocialPosts.groupId, memberGroupIds),
          authorNotBlocked,
          authorNotHidden,
          authorNotMuted,
          groupHoldOk,
          postNotHidden,
        )
      : sql`false`

  const pageVisible =
    visiblePageIds.length > 0
      ? and(
          inArray(sfSocialPosts.pageId, visiblePageIds),
          authorNotBlocked,
          authorNotHidden,
          authorNotMuted,
          staffOk,
          postNotHidden,
        )
      : sql`false`

  // Staff private-read: only_me / friends / group without friendship or membership
  // (parity with canViewPost). Block + author-hidden still deny. Mute / hide also cut.
  const staffPrivateVisible = canManagePosts
    ? and(
        authorNotBlocked,
        authorNotHidden,
        authorNotMuted,
        isNull(sfSocialPosts.pageId),
        inArray(sfSocialPosts.audience, ['only_me', 'friends', 'group', 'public']),
        staffOk,
        postNotHidden,
      )
    : sql`false`

  // Staff private-read of page posts the viewer does not like or admin.
  const staffPageVisible = canManagePosts
    ? and(
        authorNotBlocked,
        authorNotHidden,
        authorNotMuted,
        isNotNull(sfSocialPosts.pageId),
        staffOk,
        postNotHidden,
      )
    : sql`false`

  // Own posts always (except viewer-hidden); friends’ friends/public; group walls;
  // liked/admin pages; staff private-read when granted.
  const visibility = or(
    and(eq(sfSocialPosts.authorUserId, viewer), postNotHidden),
    friendVisible,
    groupVisible,
    pageVisible,
    staffPrivateVisible,
    staffPageVisible,
  )

  let rows: (typeof sfSocialPosts.$inferSelect)[] = []
  try {
    rows = await db
      .select()
      .from(sfSocialPosts)
      .where(
        and(
          visibility,
          ne(sfSocialPosts.kind, 'conversation'),
          homeFeedCursorSql(opts?.cursor),
        ),
      )
      .orderBy(desc(sfSocialPosts.createdAt), desc(sfSocialPosts.id))
      .limit(limit)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) return []
    throw error
  }

  const posts = rows.map(mapPostRow).filter((p): p is PostRecord => Boolean(p))
  return hydratePostsMedia(posts)
}

/** Member wall posts the viewer may see. */
export async function listMemberFeedPosts(
  viewerUserId: string | null,
  authorUserId: string,
  opts?: { limit?: number; cursor?: HomeFeedCursor | null },
): Promise<PostRecord[]> {
  const author = authorUserId.trim()
  if (!author) return []
  const limit = Math.min(Math.max(1, Math.floor(opts?.limit ?? 50)), 100)
  const batch = Math.min(Math.max(limit, 1), 100)
  const visible: PostRecord[] = []
  let cursor = opts?.cursor ?? null

  try {
    while (visible.length < limit) {
      const rows = await db
        .select()
        .from(sfSocialPosts)
        .where(and(eq(sfSocialPosts.authorUserId, author), homeFeedCursorSql(cursor)))
        .orderBy(desc(sfSocialPosts.createdAt), desc(sfSocialPosts.id))
        .limit(batch)
      const posts = rows.map(mapPostRow).filter((p): p is PostRecord => Boolean(p))
      if (posts.length === 0) break
      const kept = await filterPostsForEngagementViewer(viewerUserId, posts)
      for (const post of kept) {
        visible.push(post)
        if (visible.length >= limit) break
      }
      const last = posts[posts.length - 1]!
      cursor = { createdAt: last.createdAt, id: last.id }
      if (posts.length < batch) break
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) return []
    throw error
  }

  return hydratePostsMedia(visible)
}
