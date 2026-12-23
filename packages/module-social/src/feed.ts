/**
 * product:social home / member feed selection (pure).
 *
 * Slice 7b: the home feed uses a visibility predicate that matches canViewPost,
 * then paginates. It does not over-fetch and drop rows in memory (that shortens
 * a page). Slice 13: group membership set (memberGroupIds). Slice 15: liked /
 * admin page sets (likedPageIds / adminPageIds).
 */

import { canViewPost, type CanViewPostContext, type PostRecord } from './posts'
import { matchesFeedQuietExclusion } from './quiet'

/**
 * Set-shaped facts the home-feed SQL predicate uses (friend / block / hidden lists).
 * Later slices that add a feed audience extend this and the parity test.
 */
export type HomeFeedVisibilityFacts = {
  /** Accepted friends of the viewer. */
  friendIds: ReadonlySet<string>
  /** Peers with either blocker column set (or status blocked). */
  blockedPeerIds: ReadonlySet<string>
  /** Authors whose account / profile is hidden from others. */
  hiddenAuthorIds: ReadonlySet<string>
  /**
   * Staff grant — staff-hidden posts and private-read (only_me / friends / group / page).
   */
  canManagePosts?: boolean
  /** Group ids the viewer belongs to (slice 13). */
  memberGroupIds?: ReadonlySet<string>
  /** Page ids the viewer likes (slice 15). */
  likedPageIds?: ReadonlySet<string>
  /** Page ids the viewer admins (slice 15). */
  adminPageIds?: ReadonlySet<string>
  /** Group ids where the viewer is owner or admin (G2 group moderators). */
  moderatorGroupIds?: ReadonlySet<string>
  /** Posts this viewer hid (viewer-only; not canViewPost). */
  hiddenPostIds?: ReadonlySet<string>
  /** Authors this viewer muted (viewer-only; friendship/follow/block unchanged). */
  mutedAuthorIds?: ReadonlySet<string>
}

/**
 * Candidate for the friends home feed before visibility.
 * Own posts always; accepted friends’ friends/public posts;
 * group wall posts for groups the viewer belongs to;
 * page wall posts for pages the viewer likes or admins.
 */
export function isHomeFeedCandidate(
  post: PostRecord,
  viewerUserId: string,
  friendIds: ReadonlySet<string>,
  memberGroupIds?: ReadonlySet<string>,
  likedPageIds?: ReadonlySet<string>,
  adminPageIds?: ReadonlySet<string>,
): boolean {
  const viewer = viewerUserId.trim()
  if (!viewer) return false
  if (post.authorUserId === viewer) return true
  if (post.pageId) {
    return Boolean(
      likedPageIds?.has(post.pageId) || adminPageIds?.has(post.pageId),
    )
  }
  if (post.audience === 'group') {
    return Boolean(post.groupId && memberGroupIds?.has(post.groupId))
  }
  if (!friendIds.has(post.authorUserId)) return false
  return post.audience === 'friends' || post.audience === 'public'
}

/** Build a canViewPost context from set-shaped feed facts for one post. */
export function canViewPostContextFromFeedFacts(
  post: PostRecord,
  viewerUserId: string | null,
  facts: HomeFeedVisibilityFacts,
): CanViewPostContext {
  const viewer = viewerUserId?.trim() || null
  const author = post.authorUserId
  return {
    viewerUserId: viewer,
    areFriends: Boolean(viewer) && facts.friendIds.has(author),
    isBlocked: Boolean(viewer) && facts.blockedPeerIds.has(author),
    authorHidden: facts.hiddenAuthorIds.has(author),
    isGroupMember: Boolean(
      post.groupId && facts.memberGroupIds?.has(post.groupId),
    ),
    isPageLiker: Boolean(post.pageId && facts.likedPageIds?.has(post.pageId)),
    isPageAdmin: Boolean(post.pageId && facts.adminPageIds?.has(post.pageId)),
    canManagePosts: facts.canManagePosts ?? false,
    isGroupModerator: Boolean(
      post.groupId && facts.moderatorGroupIds?.has(post.groupId),
    ),
  }
}

/**
 * In-memory evaluation of the canViewPost SQL predicate (set facts).
 * Encodes the same branches as canViewPost without calling it — parity tests
 * compare both. Later feed audiences extend this and the SQL WHERE together.
 */
export function matchesCanViewPostPredicate(
  post: PostRecord,
  viewerUserId: string | null,
  facts: HomeFeedVisibilityFacts,
): boolean {
  const viewer = viewerUserId?.trim() || null
  if (viewer && viewer === post.authorUserId) return true

  if (viewer && facts.blockedPeerIds.has(post.authorUserId)) return false
  if (facts.hiddenAuthorIds.has(post.authorUserId)) return false
  const staff = facts.canManagePosts ?? false
  const groupMod = Boolean(
    post.groupId && facts.moderatorGroupIds?.has(post.groupId),
  )
  const groupHeld =
    post.groupHold === true || post.groupModeratorHidden === true
  if (post.pendingReview && !staff && !(groupMod && groupHeld)) return false
  if (post.staffHidden && !staff) return false
  if (groupHeld && !staff && !groupMod) return false

  if (post.pageId) {
    return Boolean(
      staff ||
        facts.likedPageIds?.has(post.pageId) ||
        facts.adminPageIds?.has(post.pageId),
    )
  }

  switch (post.audience) {
    case 'only_me':
      return Boolean(viewer) && staff
    case 'friends':
      return (
        Boolean(viewer) &&
        (facts.friendIds.has(post.authorUserId) || staff)
      )
    case 'public':
      return true
    case 'group':
      return Boolean(
        viewer &&
          ((post.groupId && facts.memberGroupIds?.has(post.groupId)) || staff),
      )
    default:
      return false
  }
}

/**
 * Home-feed row predicate: candidate scope plus canViewPost, then quiet cut.
 * This is what the SQL WHERE encodes before LIMIT.
 * Staff grant skips the friends-graph candidate cut so private-read posts
 * (only_me / non-friend friends / non-member group) stay in the SQL page.
 * Hidden posts and muted authors are excluded after canViewPost parity
 * (permalink still uses canViewPost alone).
 */
export function matchesHomeFeedVisibilityPredicate(
  post: PostRecord,
  viewerUserId: string,
  facts: HomeFeedVisibilityFacts,
): boolean {
  if (!(facts.canManagePosts ?? false)) {
    if (
      !isHomeFeedCandidate(
        post,
        viewerUserId,
        facts.friendIds,
        facts.memberGroupIds,
        facts.likedPageIds,
        facts.adminPageIds,
      )
    ) {
      return false
    }
  }
  if (!matchesCanViewPostPredicate(post, viewerUserId, facts)) return false
  if (
    matchesFeedQuietExclusion(post, viewerUserId, {
      hiddenPostIds: facts.hiddenPostIds,
      mutedAuthorIds: facts.mutedAuthorIds,
    })
  ) {
    return false
  }
  return true
}

/** Keep posts the viewer may read, newest first. */
export function selectVisibleFeedPosts(
  posts: readonly PostRecord[],
  ctxForPost: (post: PostRecord) => CanViewPostContext,
): PostRecord[] {
  return posts
    .filter((post) => canViewPost(post, ctxForPost(post)))
    .slice()
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

/**
 * Home feed: filter candidates with canViewPost.
 * Prefer matchesHomeFeedVisibilityPredicate + paginateFeedPosts for paged reads.
 */
export function selectHomeFeedPosts(
  posts: readonly PostRecord[],
  viewerUserId: string,
  friendIds: ReadonlySet<string>,
  ctxForPost: (post: PostRecord) => CanViewPostContext,
  memberGroupIds?: ReadonlySet<string>,
  likedPageIds?: ReadonlySet<string>,
  adminPageIds?: ReadonlySet<string>,
): PostRecord[] {
  const candidates = posts.filter((post) =>
    isHomeFeedCandidate(
      post,
      viewerUserId,
      friendIds,
      memberGroupIds,
      likedPageIds,
      adminPageIds,
    ),
  )
  return selectVisibleFeedPosts(candidates, ctxForPost)
}

/**
 * Paginate posts already filtered by the visibility predicate (newest first).
 * Does not over-fetch and drop — that is the short-page failure path.
 */
export function paginateFeedPosts(
  visibleNewestFirst: readonly PostRecord[],
  limit: number,
): PostRecord[] {
  const capped = Math.min(Math.max(1, Math.floor(limit)), 100)
  return visibleNewestFirst.slice(0, capped)
}

/** Last row of the previous page. Order is createdAt desc, then id desc. */
export type HomeFeedCursor = {
  createdAt: Date
  id: string
}

/** Parse the home-feed `before` / `beforeId` query pair. */
export function readFeedCursor(
  before: string | undefined,
  beforeId: string | undefined,
): HomeFeedCursor | null {
  const id = beforeId?.trim() ?? ''
  const raw = before?.trim() ?? ''
  if (!id || !raw) return null
  const createdAt = new Date(raw)
  if (Number.isNaN(createdAt.getTime())) return null
  return { createdAt, id }
}

/** Older-page href using the same `before` / `beforeId` pair as `/feed`. */
export function feedOlderHref(
  path: string,
  last: { createdAt: Date; id: string } | undefined,
  pageSize: number,
  count: number,
  extra?: Record<string, string | undefined>,
): string | null {
  if (!last || count !== pageSize) return null
  const params = new URLSearchParams()
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value) params.set(key, value)
    }
  }
  params.set('before', last.createdAt.toISOString())
  params.set('beforeId', last.id)
  return `${path}?${params.toString()}`
}

function compareHomeFeedNewestFirst(a: PostRecord, b: PostRecord): number {
  const byTime = b.createdAt.getTime() - a.createdAt.getTime()
  if (byTime !== 0) return byTime
  if (a.id === b.id) return 0
  return a.id < b.id ? 1 : -1
}

function usableHomeFeedCursor(
  cursor: HomeFeedCursor | null | undefined,
): HomeFeedCursor | null {
  if (!cursor) return null
  const id = cursor.id.trim()
  if (!id || Number.isNaN(cursor.createdAt.getTime())) return null
  return { createdAt: cursor.createdAt, id }
}

/** True when `row` sorts after `cursor` in createdAt desc, id desc. */
export function isStrictlyOlderThanFeedCursor(
  row: { createdAt: Date; id: string },
  cursor: HomeFeedCursor,
): boolean {
  const rowTime = row.createdAt.getTime()
  const cursorTime = cursor.createdAt.getTime()
  if (rowTime < cursorTime) return true
  if (rowTime > cursorTime) return false
  return row.id < cursor.id
}

function compareCreatedAtIdNewestFirst(
  a: { createdAt: Date; id: string },
  b: { createdAt: Date; id: string },
): number {
  const byTime = b.createdAt.getTime() - a.createdAt.getTime()
  if (byTime !== 0) return byTime
  if (a.id === b.id) return 0
  return a.id < b.id ? 1 : -1
}

/**
 * Page rows already ordered createdAt desc, id desc.
 * Optional cursor keeps rows strictly older than that pair.
 * `isVisible` drops denied rows before LIMIT so a page does not come back short.
 */
export function selectCreatedAtIdCursorPage<T extends { createdAt: Date; id: string }>(
  rows: readonly T[],
  limit: number,
  cursor?: HomeFeedCursor | null,
  isVisible?: (row: T) => boolean,
): T[] {
  const ordered = rows.slice().sort(compareCreatedAtIdNewestFirst)
  const cutoff = usableHomeFeedCursor(cursor)
  const inWindow = cutoff
    ? ordered.filter((row) => isStrictlyOlderThanFeedCursor(row, cutoff))
    : ordered
  const visible = isVisible ? inWindow.filter(isVisible) : inWindow
  const capped = Math.min(Math.max(1, Math.floor(limit)), 100)
  return visible.slice(0, capped)
}

/**
 * Member wall page: that author’s posts the viewer may see, then the home-feed
 * cursor. canViewPost still denies hidden rows on page two.
 */
export function selectMemberFeedPage(
  postsNewestFirst: readonly PostRecord[],
  authorUserId: string,
  ctxForPost: (post: PostRecord) => CanViewPostContext,
  limit: number,
  cursor?: HomeFeedCursor | null,
): PostRecord[] {
  const author = authorUserId.trim()
  return selectCreatedAtIdCursorPage(
    postsNewestFirst.filter((post) => post.authorUserId === author),
    limit,
    cursor,
    (post) => canViewPost(post, ctxForPost(post)),
  )
}

/**
 * Full home-feed page: order createdAt desc, then id desc, keep rows that
 * match the visibility predicate, then LIMIT. An optional cursor keeps rows
 * strictly older than that pair so the next page continues after the last row.
 * Scan the whole ordered list so a page does not come back short.
 */
export function selectHomeFeedPageByPredicate(
  postsNewestFirst: readonly PostRecord[],
  viewerUserId: string,
  facts: HomeFeedVisibilityFacts,
  limit: number,
  cursor?: HomeFeedCursor | null,
): PostRecord[] {
  const ordered = postsNewestFirst.slice().sort(compareHomeFeedNewestFirst)
  const cutoff = usableHomeFeedCursor(cursor)
  const inWindow = cutoff
    ? ordered.filter((post) => isStrictlyOlderThanFeedCursor(post, cutoff))
    : ordered
  const visible = inWindow.filter((post) =>
    matchesHomeFeedVisibilityPredicate(post, viewerUserId, facts),
  )
  return paginateFeedPosts(visible, limit)
}

/**
 * Old load-then-filter page: take only the first overfetch window, then filter.
 * Can return fewer than `limit` even when more visible posts exist (failure path).
 */
export function loadThenFilterHomeFeedPage(
  postsNewestFirst: readonly PostRecord[],
  viewerUserId: string,
  facts: HomeFeedVisibilityFacts,
  limit: number,
  overfetchMultiplier = 3,
): PostRecord[] {
  const capped = Math.min(Math.max(1, Math.floor(limit)), 100)
  const windowSize = Math.min(capped * overfetchMultiplier, 300)
  const window = postsNewestFirst.slice(0, windowSize)
  const visible: PostRecord[] = []
  for (const post of window) {
    if (matchesHomeFeedVisibilityPredicate(post, viewerUserId, facts)) {
      visible.push(post)
      if (visible.length >= capped) break
    }
  }
  return visible
}

/** Member wall: that author’s posts the viewer may see. */
export function selectMemberFeedPosts(
  posts: readonly PostRecord[],
  authorUserId: string,
  ctxForPost: (post: PostRecord) => CanViewPostContext,
): PostRecord[] {
  const author = authorUserId.trim()
  const candidates = posts.filter((post) => post.authorUserId === author)
  return selectVisibleFeedPosts(candidates, ctxForPost)
}
