/**
 * product:social pages persistence — directory, admins, likes, wall.
 */

import 'server-only'

import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm'

import { db } from '@/core/db'

import { areBlocked } from './friends-store'
import type { CanInteractContext } from './interact'
import { getMemberBannedAt, isMemberAccountHidden } from './members-store'
import {
  createPageWallPost,
  decideAddPageAdmin,
  decideAdminUpdatePage,
  decideCreatePage,
  decideCreatePageDraft,
  decideDeletePage,
  decideDeletePageDraft,
  decideLikePage,
  decidePublishPage,
  decideSetPageCover,
  decideSetPageVerified,
  decideUnlikePage,
  decideUpdatePageDraft,
  decideUpdatePageSettings,
  isPageAdminRow,
  slugifyPageLabel,
  type AddPageAdminInput,
  type AdminUpdatePageInput,
  type CreatePageDraftInput,
  type CreatePageInput,
  type CreatePageWallPostInput,
  type LikePageInput,
  type PageAdminMutationResult,
  type PageAdminRecord,
  type PageLikeMutationResult,
  type PageLikeRecord,
  type PageMutationResult,
  type PagePublishMutationResult,
  type PageRecord,
  type PageRefuseReason,
  type PublishPageInput,
  type UpdatePageDraftInput,
  type UpdatePageSettingsInput,
} from './pages'
import { pageNameTaken, pageNamesMatch } from './page-contact'
import {
  PAGE_PUBLISH_WINDOW_MS,
  decideApprovePageHandle,
  decideCancelPageHandlePending,
  decideClaimPageHandle,
  decideRejectPageHandle,
  evaluateHandleAvailability,
  normalizeSocialHandle,
  pagePassesDiscoveryGate,
  pageVisibleOnDirectory,
  type HandleAvailability,
  type PageHandleClaimRefuseReason,
  type SocialHandleRecord,
  type SocialHandleStatus,
} from './handles'
import {
  toPostRecord,
  type PostMutationResult,
  type PostRecord,
} from './posts'
import type { HomeFeedCursor } from './feed'
import { createdAtIdCursorSql } from './feed-cursor-sql'
import { filterWallPostsForViewer, hydratePostsMedia } from './posts-store'
import type { PageUrlHandleLookup } from './page-url'
import { resolvePageUrlSegment } from './page-url'
import {
  sfSocialHandles,
  sfSocialPageAdmins,
  sfSocialPageLikes,
  sfSocialPagePublishEvents,
  sfSocialPages,
  sfSocialPosts,
  sfSocialReports,
} from '@/modules/social/schema'

type SocialDbTx = Parameters<Parameters<typeof db.transaction>[0]>[0]

function mapPage(row: typeof sfSocialPages.$inferSelect): PageRecord {
  const status = row.status === 'draft' ? 'draft' : 'active'
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    email: row.email ?? '',
    telephone: row.telephone ?? '',
    website: row.website ?? '',
    whatsapp: row.whatsapp ?? '',
    tiktok: row.tiktok ?? '',
    instagram: row.instagram ?? '',
    coverMediaId: row.coverMediaId,
    avatarMediaId: row.avatarMediaId ?? null,
    ownerUserId: row.ownerUserId,
    sitePageId: row.sitePageId,
    status,
    categoryId: row.categoryId ?? null,
    discoveryExempt: Boolean(row.discoveryExempt),
    publishedAt: row.publishedAt ?? null,
    handleChangedAt: row.handleChangedAt ?? null,
    verifiedAt: row.verifiedAt,
    extensions: (row.extensions ?? {}) as Record<string, unknown>,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

type PageNameExecutor = Pick<typeof db, 'select'>

async function loadPageNameRows(
  executor: PageNameExecutor = db,
): Promise<Array<{ id: string; name: string }>> {
  try {
    return await executor
      .select({ id: sfSocialPages.id, name: sfSocialPages.name })
      .from(sfSocialPages)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_pages|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

async function storePageNameTaken(
  name: string,
  exceptPageId?: string | null,
  executor: PageNameExecutor = db,
): Promise<boolean> {
  const rows = await loadPageNameRows(executor)
  return pageNameTaken(rows, name, exceptPageId)
}

function mapAdmin(row: typeof sfSocialPageAdmins.$inferSelect): PageAdminRecord {
  return {
    id: row.id,
    pageId: row.pageId,
    userId: row.userId,
    addedByUserId: row.addedByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapLike(row: typeof sfSocialPageLikes.$inferSelect): PageLikeRecord {
  return {
    id: row.id,
    pageId: row.pageId,
    userId: row.userId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapPostRow(row: typeof sfSocialPosts.$inferSelect): PostRecord | null {
  return toPostRecord(row)
}

export async function findPage(pageId: string): Promise<PageRecord | null> {
  const id = pageId.trim()
  if (!id) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialPages)
      .where(eq(sfSocialPages.id, id))
      .limit(1)
    const row = rows[0]
    return row ? mapPage(row) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_pages|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

export async function findPageBySlug(slug: string): Promise<PageRecord | null> {
  const s = slug.trim().toLowerCase()
  if (!s) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialPages)
      .where(eq(sfSocialPages.slug, s))
      .limit(1)
    const row = rows[0]
    return row ? mapPage(row) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_pages|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

export async function findPageAdmin(
  pageId: string,
  userId: string,
): Promise<PageAdminRecord | null> {
  const p = pageId.trim()
  const u = userId.trim()
  if (!p || !u) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialPageAdmins)
      .where(
        and(eq(sfSocialPageAdmins.pageId, p), eq(sfSocialPageAdmins.userId, u)),
      )
      .limit(1)
    const row = rows[0]
    return row ? mapAdmin(row) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page_admins|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

export async function findPageLike(
  pageId: string,
  userId: string,
): Promise<PageLikeRecord | null> {
  const p = pageId.trim()
  const u = userId.trim()
  if (!p || !u) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialPageLikes)
      .where(and(eq(sfSocialPageLikes.pageId, p), eq(sfSocialPageLikes.userId, u)))
      .limit(1)
    const row = rows[0]
    return row ? mapLike(row) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page_likes|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

/** Page ids this member likes (home-feed / canViewPost sets). */
export async function listLikedPageIds(userId: string): Promise<string[]> {
  const self = userId.trim()
  if (!self) return []
  try {
    const rows = await db
      .select({ pageId: sfSocialPageLikes.pageId })
      .from(sfSocialPageLikes)
      .where(eq(sfSocialPageLikes.userId, self))
    return rows.map((row) => row.pageId).filter(Boolean)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page_likes|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

/** Page ids this member admins (home-feed / canViewPost sets). */
export async function listAdminPageIds(userId: string): Promise<string[]> {
  const self = userId.trim()
  if (!self) return []
  try {
    const rows = await db
      .select({ pageId: sfSocialPageAdmins.pageId })
      .from(sfSocialPageAdmins)
      .where(eq(sfSocialPageAdmins.userId, self))
    return rows.map((row) => row.pageId).filter(Boolean)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page_admins|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

export async function isUserPageLiker(
  userId: string,
  pageId: string,
): Promise<boolean> {
  const like = await findPageLike(pageId, userId)
  return Boolean(like)
}

export async function isUserPageAdmin(input: {
  userId: string
  pageId: string
}): Promise<boolean> {
  const admin = await findPageAdmin(input.pageId, input.userId)
  return isPageAdminRow(admin)
}

export async function createPage(
  input: CreatePageInput,
  extras?: { canCreate?: boolean },
): Promise<
  | { ok: true; page: PageRecord; ownerAdmin: PageAdminRecord }
  | { ok: false; reason: PageRefuseReason }
> {
  const slug = (input.slug?.trim() || slugifyPageLabel(input.name)).trim().toLowerCase()
  const { loadSocialModuleSettings } = await import('./settings')
  const [slugClash, ownerBannedAt, pack] = await Promise.all([
    (async () => {
      try {
        const rows = await db
          .select({ id: sfSocialPages.id })
          .from(sfSocialPages)
          .where(eq(sfSocialPages.slug, slug))
          .limit(1)
        return rows.length > 0
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error)
        if (/sf_social_pages|does not exist|relation/i.test(msg)) return false
        throw error
      }
    })(),
    getMemberBannedAt(input.ownerUserId),
    loadSocialModuleSettings(),
  ])

  const decision = decideCreatePage(
    { ...input, slug },
    {
      slugTaken: slugClash,
      ownerBannedAt,
      allowPages: pack.settings.allowPages,
      canCreate: extras?.canCreate,
      pagesNeedApproval: pack.settings.pagesNeedApproval,
    },
  )
  if (!decision.ok) return decision

  try {
    await db.transaction(async (tx) => {
      await tx.insert(sfSocialPages).values({
        id: decision.page.id,
        name: decision.page.name,
        slug: decision.page.slug,
        description: decision.page.description,
        email: decision.page.email,
        telephone: decision.page.telephone,
        website: decision.page.website,
        whatsapp: decision.page.whatsapp,
        tiktok: decision.page.tiktok,
        instagram: decision.page.instagram,
        coverMediaId: decision.page.coverMediaId,
        avatarMediaId: decision.page.avatarMediaId,
        ownerUserId: decision.page.ownerUserId,
        sitePageId: decision.page.sitePageId,
        status: decision.page.status,
        categoryId: decision.page.categoryId,
        discoveryExempt: decision.page.discoveryExempt,
        publishedAt: decision.page.publishedAt,
        handleChangedAt: decision.page.handleChangedAt,
        verifiedAt: decision.page.verifiedAt,
        extensions: decision.page.extensions,
        createdAt: decision.page.createdAt,
        updatedAt: decision.page.updatedAt,
      })
      await tx.insert(sfSocialPageAdmins).values({
        id: decision.ownerAdmin.id,
        pageId: decision.ownerAdmin.pageId,
        userId: decision.ownerAdmin.userId,
        addedByUserId: decision.ownerAdmin.addedByUserId,
        createdAt: decision.ownerAdmin.createdAt,
        updatedAt: decision.ownerAdmin.updatedAt,
      })
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page|unique|duplicate|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'slug_taken' }
    }
    throw error
  }
  return decision
}

async function interactAgainstOwner(
  actorUserId: string,
  ownerUserId: string,
): Promise<CanInteractContext> {
  const actor = actorUserId.trim()
  const owner = ownerUserId.trim()
  if (!actor || !owner || actor === owner) {
    return {
      isBlocked: false,
      actorHidden: false,
      otherHidden: false,
      actorBannedAt: null,
      otherBannedAt: null,
    }
  }
  const [blocked, actorHidden, otherHidden, actorBannedAt, otherBannedAt] =
    await Promise.all([
      areBlocked(actor, owner),
      isMemberAccountHidden(actor),
      isMemberAccountHidden(owner),
      getMemberBannedAt(actor),
      getMemberBannedAt(owner),
    ])
  return {
    isBlocked: blocked,
    actorHidden,
    otherHidden,
    actorBannedAt,
    otherBannedAt,
  }
}

export async function addPageAdmin(
  input: Omit<AddPageAdminInput, 'interact'> & { interact?: CanInteractContext },
): Promise<PageAdminMutationResult> {
  const [page, actorAdmin, current] = await Promise.all([
    findPage(input.pageId),
    findPageAdmin(input.pageId, input.actorUserId),
    findPageAdmin(input.pageId, input.targetUserId),
  ])
  const interact =
    input.interact ??
    (page
      ? await interactAgainstOwner(input.actorUserId, input.targetUserId)
      : {
          isBlocked: false,
          actorHidden: false,
          otherHidden: false,
          actorBannedAt: null,
          otherBannedAt: null,
        })
  const decision = decideAddPageAdmin(page, actorAdmin, current, {
    ...input,
    interact,
  })
  if (!decision.ok) return decision
  try {
    await db.insert(sfSocialPageAdmins).values({
      id: decision.admin.id,
      pageId: decision.admin.pageId,
      userId: decision.admin.userId,
      addedByUserId: decision.admin.addedByUserId,
      createdAt: decision.admin.createdAt,
      updatedAt: decision.admin.updatedAt,
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/unique|duplicate/i.test(msg)) return { ok: false, reason: 'already_admin' }
    if (/sf_social_page_admins|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function likePage(
  input: Omit<LikePageInput, 'interact' | 'ownerUserId'> & {
    interact?: CanInteractContext
  },
): Promise<PageLikeMutationResult> {
  const { loadSocialModuleSettings } = await import('./settings')
  const [page, current, pack] = await Promise.all([
    findPage(input.pageId),
    findPageLike(input.pageId, input.userId),
    loadSocialModuleSettings(),
  ])
  const interact =
    input.interact ??
    (page ? await interactAgainstOwner(input.userId, page.ownerUserId) : undefined)
  const decision = decideLikePage(
    page,
    current,
    {
      ...input,
      interact,
      ownerUserId: page?.ownerUserId,
    },
    {
      allowPages: pack.settings.allowPages,
      allowPageLikes: pack.settings.allowPageLikes,
    },
  )
  if (!decision.ok) return decision
  try {
    if (current) {
      await db
        .update(sfSocialPageLikes)
        .set({ updatedAt: decision.like.updatedAt })
        .where(eq(sfSocialPageLikes.id, current.id))
    } else {
      await db.insert(sfSocialPageLikes).values({
        id: decision.like.id,
        pageId: decision.like.pageId,
        userId: decision.like.userId,
        createdAt: decision.like.createdAt,
        updatedAt: decision.like.updatedAt,
      })
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/unique|duplicate/i.test(msg)) {
      // Concurrent insert — treat as update of the open row.
      const existing = await findPageLike(input.pageId, input.userId)
      if (existing) {
        await db
          .update(sfSocialPageLikes)
          .set({ updatedAt: decision.like.updatedAt })
          .where(eq(sfSocialPageLikes.id, existing.id))
        return { ok: true, like: { ...existing, updatedAt: decision.like.updatedAt } }
      }
      return { ok: false, reason: 'already_liked' }
    }
    if (/sf_social_page_likes|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/** Staff verify / clear verifiedAt (admin pages list). */
export async function setPageVerified(
  pageId: string,
  verified: boolean,
): Promise<PageMutationResult> {
  const page = await findPage(pageId)
  const decision = decideSetPageVerified(page, verified)
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialPages)
      .set({
        verifiedAt: decision.page.verifiedAt,
        updatedAt: decision.page.updatedAt,
      })
      .where(eq(sfSocialPages.id, decision.page.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_pages|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function setPageCover(input: {
  pageId: string
  actorUserId: string
  coverMediaId: string | null
  coverFrame?: { x: number; y: number; zoom: number } | null
  staffOverride?: boolean
}): Promise<PageMutationResult> {
  const [page, actorIsAdmin] = await Promise.all([
    findPage(input.pageId),
    isUserPageAdmin({ userId: input.actorUserId, pageId: input.pageId }),
  ])
  const decision = decideSetPageCover(
    page,
    actorIsAdmin,
    {
      coverMediaId: input.coverMediaId,
      coverFrame: input.coverFrame,
    },
    { staffOverride: input.staffOverride },
  )
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialPages)
      .set({
        coverMediaId: decision.page.coverMediaId,
        extensions: decision.page.extensions,
        updatedAt: decision.page.updatedAt,
      })
      .where(eq(sfSocialPages.id, decision.page.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_pages|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function unlikePage(
  pageId: string,
  userId: string,
): Promise<
  | { ok: true; removed: PageLikeRecord }
  | { ok: false; reason: PageRefuseReason }
> {
  const [page, current] = await Promise.all([
    findPage(pageId),
    findPageLike(pageId, userId),
  ])
  const decision = decideUnlikePage(page, current, userId)
  if (!decision.ok) return decision
  try {
    await db
      .delete(sfSocialPageLikes)
      .where(eq(sfSocialPageLikes.id, decision.removed.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page_likes|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function createPageWallPostInDb(
  input: CreatePageWallPostInput,
): Promise<PostMutationResult> {
  const admin = await findPageAdmin(input.pageId, input.authorUserId)
  const authorBannedAt = await getMemberBannedAt(input.authorUserId)
  const { loadSocialModuleSettings } = await import('./settings')
  const { isComposerPostKindEnabled } = await import('./pack-settings')
  const pack = await loadSocialModuleSettings()
  const decision = createPageWallPost(admin, input, {
    authorBannedAt,
    isKindEnabled: (kind) => isComposerPostKindEnabled(kind, pack.settings),
    holdForStaffReview: pack.settings.holdNewPostsForReview,
    blockedWords: pack.settings.blockedWords,
  })
  if (!decision.ok) return decision

  try {
    await db.insert(sfSocialPosts).values({
      id: decision.post.id,
      authorUserId: decision.post.authorUserId,
      body: decision.post.body,
      kind: decision.post.kind,
      audience: decision.post.audience,
      groupId: decision.post.groupId,
      pageId: decision.post.pageId,
      staffHidden: decision.post.staffHidden,
      pendingReview: decision.post.pendingReview,
      groupHold: decision.post.groupHold,
      groupModeratorHidden: decision.post.groupModeratorHidden,
      isAnnouncement: decision.post.isAnnouncement,
      isSticky: decision.post.isSticky,
      editedAt: decision.post.editedAt,
      extensions: decision.post.extensions,
      createdAt: decision.post.createdAt,
      updatedAt: decision.post.updatedAt,
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  try {
    const { syncPostMentionsAndTags } = await import('./mentions-tags-saves-store')
    await syncPostMentionsAndTags(
      decision.post.id,
      decision.post.authorUserId,
      decision.post.body,
    )
  } catch {
    // Soft-fail — post row stays; tags/mentions can be repaired on edit.
  }
  return decision
}

export type PageDirectoryItem = {
  page: PageRecord
  likeCount: number
}

/** Admin list row: page + active handle + discovery listed flag. */
export type AdminPageListItem = {
  page: PageRecord
  activeHandle: string | null
  /** Exempt counts as listed; drafts are never listed. */
  listed: boolean
}

export type PendingPageHandleQueueItem = {
  pending: SocialHandleRecord
  page: PageRecord | null
}

/** Directory `/feed/pages` (+ particle source=all). Admin may pass discoveryOnly: false. */
export async function listPagesDirectory(opts?: {
  limit?: number
  /**
   * When true (default), keep grandfathered pages and active pages that have
   * both avatar and description. Admin verified list uses false.
   * The signed-in owner still sees their own active pages.
   */
  discoveryOnly?: boolean
  viewerUserId?: string | null
  cursor?: HomeFeedCursor | null
}): Promise<PageDirectoryItem[]> {
  const limit = Math.min(Math.max(1, Math.floor(opts?.limit ?? 50)), 100)
  const discoveryOnly = opts?.discoveryOnly !== false
  const batch = discoveryOnly ? Math.min(Math.max(limit, 1), 100) : limit
  const pages: PageRecord[] = []
  let cursor = opts?.cursor ?? null
  try {
    while (pages.length < limit) {
      const cursorSql = createdAtIdCursorSql(
        sfSocialPages.createdAt,
        sfSocialPages.id,
        cursor,
      )
      const rows = await db
        .select()
        .from(sfSocialPages)
        .where(cursorSql)
        .orderBy(desc(sfSocialPages.createdAt), desc(sfSocialPages.id))
        .limit(batch)
      if (rows.length === 0) break
      const mapped = rows.map(mapPage)
      const kept = discoveryOnly
        ? mapped.filter((page) => pageVisibleOnDirectory(page, opts?.viewerUserId))
        : mapped
      for (const page of kept) {
        pages.push(page)
        if (pages.length >= limit) break
      }
      const last = mapped[mapped.length - 1]!
      cursor = { createdAt: last.createdAt, id: last.id }
      if (!discoveryOnly || rows.length < batch) break
    }
    if (pages.length === 0) return []
    const pageIds = pages.map((p) => p.id)
    const counts = await db
      .select({
        pageId: sfSocialPageLikes.pageId,
        count: sql<number>`count(*)::int`,
      })
      .from(sfSocialPageLikes)
      .where(inArray(sfSocialPageLikes.pageId, pageIds))
      .groupBy(sfSocialPageLikes.pageId)
    const countById = new Map(counts.map((row) => [row.pageId, Number(row.count) || 0]))
    return pages.map((page) => ({
      page,
      likeCount: countById.get(page.id) ?? 0,
    }))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_pages|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

/** Admin `/admin/social/pages` list — drafts included; discoveryOnly off. */
export async function listAdminPages(opts?: {
  limit?: number
}): Promise<AdminPageListItem[]> {
  const directory = await listPagesDirectory({
    limit: opts?.limit ?? 100,
    discoveryOnly: false,
  })
  if (directory.length === 0) return []
  const pageIds = directory.map((row) => row.page.id)
  const handleByPage = new Map<string, string>()
  try {
    const handles = await db
      .select({
        entityId: sfSocialHandles.entityId,
        handle: sfSocialHandles.handle,
      })
      .from(sfSocialHandles)
      .where(
        and(
          eq(sfSocialHandles.kind, 'page'),
          eq(sfSocialHandles.status, 'active'),
          inArray(sfSocialHandles.entityId, pageIds),
        ),
      )
    for (const row of handles) {
      const handle = row.handle?.trim().toLowerCase()
      if (handle) handleByPage.set(row.entityId, handle)
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (!/sf_social_handles|does not exist|relation/i.test(msg)) throw error
  }
  return directory.map(({ page }) => ({
    page,
    activeHandle: handleByPage.get(page.id) ?? null,
    listed: pagePassesDiscoveryGate(page),
  }))
}

/** Pending page-handle queue for `/admin/social/pages/handles`. */
export async function listPendingPageHandles(opts?: {
  limit?: number
}): Promise<PendingPageHandleQueueItem[]> {
  const limit = Math.min(Math.max(1, Math.floor(opts?.limit ?? 100)), 200)
  try {
    const rows = await db
      .select()
      .from(sfSocialHandles)
      .where(
        and(eq(sfSocialHandles.kind, 'page'), eq(sfSocialHandles.status, 'pending')),
      )
      .orderBy(desc(sfSocialHandles.createdAt))
      .limit(limit)
    if (rows.length === 0) return []
    const pending = rows.map(mapHandleRow)
    const pageIds = [...new Set(pending.map((row) => row.entityId))]
    const pages =
      pageIds.length === 0
        ? []
        : await db
            .select()
            .from(sfSocialPages)
            .where(inArray(sfSocialPages.id, pageIds))
    const pageById = new Map(pages.map((row) => [row.id, mapPage(row)]))
    return pending.map((row) => ({
      pending: row,
      page: pageById.get(row.entityId) ?? null,
    }))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_handles|sf_social_pages|does not exist|relation/i.test(msg)) {
      return []
    }
    throw error
  }
}

export type SocialPageListItem = {
  pageId: string
  name: string
  slug: string
  likeCount: number
  coverMediaId: string | null
  avatarMediaId: string | null
  ownerUserId: string
}

function toSocialPageListItem(page: PageRecord, likeCount: number): SocialPageListItem {
  return {
    pageId: page.id,
    name: page.name,
    slug: page.slug,
    likeCount,
    coverMediaId: page.coverMediaId,
    avatarMediaId: page.avatarMediaId,
    ownerUserId: page.ownerUserId,
  }
}

function mapHandleRow(row: typeof sfSocialHandles.$inferSelect): SocialHandleRecord {
  return {
    id: row.id,
    kind: row.kind === 'group' ? 'group' : 'page',
    entityId: row.entityId,
    handle: row.handle,
    status: row.status as SocialHandleStatus,
    requesterUserId: row.requesterUserId,
    decidedByUserId: row.decidedByUserId ?? null,
    decidedAt: row.decidedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function likeCountsForPages(pageIds: string[]): Promise<Map<string, number>> {
  if (pageIds.length === 0) return new Map()
  const counts = await db
    .select({
      pageId: sfSocialPageLikes.pageId,
      count: sql<number>`count(*)::int`,
    })
    .from(sfSocialPageLikes)
    .where(inArray(sfSocialPageLikes.pageId, pageIds))
    .groupBy(sfSocialPageLikes.pageId)
  return new Map(counts.map((row) => [row.pageId, Number(row.count) || 0]))
}

/** Pages the viewer likes (social-pages particle source=viewer). */
export async function listMyLikedPages(
  userId: string,
  limit = 20,
): Promise<SocialPageListItem[]> {
  const self = userId.trim()
  if (!self) return []
  const capped = Math.min(Math.max(1, Math.floor(limit)), 100)
  try {
    const likes = await db
      .select()
      .from(sfSocialPageLikes)
      .where(eq(sfSocialPageLikes.userId, self))
      .orderBy(desc(sfSocialPageLikes.updatedAt))
      .limit(capped)
    if (likes.length === 0) return []
    const pageIds = likes.map((row) => row.pageId)
    const pages = await db
      .select()
      .from(sfSocialPages)
      .where(inArray(sfSocialPages.id, pageIds))
    const byId = new Map(
      pages
        .map(mapPage)
        .filter(pagePassesDiscoveryGate)
        .map((row) => [row.id, row] as const),
    )
    const countById = await likeCountsForPages(pageIds)
    const out: SocialPageListItem[] = []
    for (const like of likes) {
      const page = byId.get(like.pageId)
      if (!page) continue
      out.push(toSocialPageListItem(page, countById.get(page.id) ?? 0))
    }
    return out
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

/** Selected pages by id (social-pages particle source=groups). */
export async function listPagesByIds(
  pageIds: readonly string[],
  limit = 20,
): Promise<SocialPageListItem[]> {
  const ids = [...new Set(pageIds.map((id) => id.trim()).filter(Boolean))]
  if (ids.length === 0) return []
  const capped = Math.min(Math.max(1, Math.floor(limit)), 100)
  const slice = ids.slice(0, capped)
  try {
    const pages = await db
      .select()
      .from(sfSocialPages)
      .where(inArray(sfSocialPages.id, slice))
    const byId = new Map(
      pages
        .map(mapPage)
        .filter(pagePassesDiscoveryGate)
        .map((row) => [row.id, row] as const),
    )
    const countById = await likeCountsForPages(slice)
    const out: SocialPageListItem[] = []
    for (const id of slice) {
      const page = byId.get(id)
      if (!page) continue
      out.push(toSocialPageListItem(page, countById.get(page.id) ?? 0))
    }
    return out
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

/** Directory rows shaped for the social-pages particle (source=all). */
export async function listPagesForParticle(
  limit = 20,
): Promise<SocialPageListItem[]> {
  const directory = await listPagesDirectory({ limit })
  return directory.map((row) => toSocialPageListItem(row.page, row.likeCount))
}

/** Wall posts for `/feed/p/[slug]` (newest first). */
export async function listPageWallPosts(
  pageId: string,
  opts?: {
    limit?: number
    cursor?: HomeFeedCursor | null
    viewerUserId?: string | null
    isPageLiker?: boolean
    isPageAdmin?: boolean
    canManagePosts?: boolean
  },
): Promise<PostRecord[]> {
  const id = pageId.trim()
  if (!id) return []
  const limit = Math.min(Math.max(1, Math.floor(opts?.limit ?? 50)), 100)
  const filterForViewer = opts != null && 'viewerUserId' in opts
  const batch = filterForViewer ? Math.min(Math.max(limit, 1), 100) : limit
  const visible: PostRecord[] = []
  let cursor = opts?.cursor ?? null
  try {
    while (visible.length < limit) {
      const rows = await db
        .select()
        .from(sfSocialPosts)
        .where(
          and(
            eq(sfSocialPosts.pageId, id),
            createdAtIdCursorSql(sfSocialPosts.createdAt, sfSocialPosts.id, cursor),
          ),
        )
        .orderBy(desc(sfSocialPosts.createdAt), desc(sfSocialPosts.id))
        .limit(batch)
      const posts = rows.map(mapPostRow).filter((row): row is PostRecord => Boolean(row))
      if (posts.length === 0) break
      const kept = filterForViewer
        ? await filterWallPostsForViewer(opts?.viewerUserId ?? null, posts, {
            isPageLiker: opts?.isPageLiker,
            isPageAdmin: opts?.isPageAdmin,
            canManagePosts: opts?.canManagePosts,
          })
        : posts
      for (const post of kept) {
        visible.push(post)
        if (visible.length >= limit) break
      }
      const last = posts[posts.length - 1]!
      cursor = { createdAt: last.createdAt, id: last.id }
      if (!filterForViewer || posts.length < batch) break
    }
    return hydratePostsMedia(visible)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

export async function countPageLikes(pageId: string): Promise<number> {
  const id = pageId.trim()
  if (!id) return 0
  try {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(sfSocialPageLikes)
      .where(eq(sfSocialPageLikes.pageId, id))
    return Number(rows[0]?.count) || 0
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page_likes|does not exist|relation/i.test(msg)) return 0
    throw error
  }
}

/**
 * Create a page draft. Cap check + insert run in one transaction (no ledger,
 * no admin audit).
 */
export async function createPageDraft(
  input: CreatePageDraftInput,
  extras?: {
    emailVerified?: boolean
    canCreate?: boolean
  },
): Promise<
  | { ok: true; page: PageRecord; ownerAdmin: PageAdminRecord }
  | { ok: false; reason: PageRefuseReason }
> {
  const { loadSocialModuleSettings } = await import('./settings')
  const [ownerBannedAt, pack] = await Promise.all([
    getMemberBannedAt(input.ownerUserId),
    loadSocialModuleSettings(),
  ])

  try {
    return await db.transaction(async (tx) => {
      const draftRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(sfSocialPages)
        .where(
          and(
            eq(sfSocialPages.ownerUserId, input.ownerUserId.trim()),
            eq(sfSocialPages.status, 'draft'),
          ),
        )
      const draftCount = Number(draftRows[0]?.count) || 0
      const nameTaken = await storePageNameTaken(input.name ?? '', null, tx)
      const decision = decideCreatePageDraft(input, {
        ownerBannedAt,
        emailVerified: extras?.emailVerified,
        allowPages: pack.settings.allowPages,
        canCreate: extras?.canCreate,
        pagesNeedApproval: pack.settings.pagesNeedApproval,
        draftCount,
        pageDraftsPerUser: pack.settings.pageDraftsPerUser,
        nameTaken,
      })
      if (!decision.ok) return decision

      await tx.insert(sfSocialPages).values({
        id: decision.page.id,
        name: decision.page.name,
        slug: decision.page.slug,
        description: decision.page.description,
        email: decision.page.email,
        telephone: decision.page.telephone,
        website: decision.page.website,
        whatsapp: decision.page.whatsapp,
        tiktok: decision.page.tiktok,
        instagram: decision.page.instagram,
        coverMediaId: decision.page.coverMediaId,
        avatarMediaId: decision.page.avatarMediaId,
        ownerUserId: decision.page.ownerUserId,
        sitePageId: decision.page.sitePageId,
        status: decision.page.status,
        categoryId: decision.page.categoryId,
        discoveryExempt: decision.page.discoveryExempt,
        publishedAt: decision.page.publishedAt,
        handleChangedAt: decision.page.handleChangedAt,
        verifiedAt: decision.page.verifiedAt,
        extensions: decision.page.extensions,
        createdAt: decision.page.createdAt,
        updatedAt: decision.page.updatedAt,
      })
      await tx.insert(sfSocialPageAdmins).values({
        id: decision.ownerAdmin.id,
        pageId: decision.ownerAdmin.pageId,
        userId: decision.ownerAdmin.userId,
        addedByUserId: decision.ownerAdmin.addedByUserId,
        createdAt: decision.ownerAdmin.createdAt,
        updatedAt: decision.ownerAdmin.updatedAt,
      })
      return decision
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page|unique|duplicate|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
}

/** Owner or Social staff update draft fields. */
export async function updatePageDraft(
  input: UpdatePageDraftInput,
  extras?: { staffOverride?: boolean },
): Promise<PageMutationResult> {
  const page = await findPage(input.pageId)
  const nextName = input.name !== undefined ? input.name : (page?.name ?? '')
  const keepingOwn =
    page != null &&
    (input.name === undefined || pageNamesMatch(input.name, page.name))
  const nameTaken =
    input.name !== undefined && !keepingOwn
      ? await storePageNameTaken(nextName, input.pageId)
      : false
  const decision = decideUpdatePageDraft(page, input, {
    staffOverride: extras?.staffOverride,
    nameTaken,
  })
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialPages)
      .set({
        categoryId: decision.page.categoryId,
        name: decision.page.name,
        description: decision.page.description,
        email: decision.page.email,
        telephone: decision.page.telephone,
        website: decision.page.website,
        whatsapp: decision.page.whatsapp,
        tiktok: decision.page.tiktok,
        instagram: decision.page.instagram,
        avatarMediaId: decision.page.avatarMediaId,
        coverMediaId: decision.page.coverMediaId,
        updatedAt: decision.page.updatedAt,
      })
      .where(eq(sfSocialPages.id, decision.page.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_pages|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/** List drafts owned by this member. */
export async function listOwnPageDrafts(
  ownerUserId: string,
): Promise<PageRecord[]> {
  const owner = ownerUserId.trim()
  if (!owner) return []
  try {
    const rows = await db
      .select()
      .from(sfSocialPages)
      .where(
        and(eq(sfSocialPages.ownerUserId, owner), eq(sfSocialPages.status, 'draft')),
      )
      .orderBy(desc(sfSocialPages.updatedAt))
    return rows.map(mapPage)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_pages|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

/**
 * Delete a draft: page row, admin rows, pending/rejected handles.
 * Media files and the publish ledger stay.
 */
export async function deletePageDraft(
  pageId: string,
  actorUserId: string,
  extras?: { staffOverride?: boolean },
): Promise<
  | { ok: true; page: PageRecord }
  | { ok: false; reason: PageRefuseReason }
> {
  const page = await findPage(pageId)
  const decision = decideDeletePageDraft(page, actorUserId, extras)
  if (!decision.ok) return decision
  try {
    await db.transaction(async (tx) => {
      await tx
        .delete(sfSocialHandles)
        .where(
          and(
            eq(sfSocialHandles.kind, 'page'),
            eq(sfSocialHandles.entityId, decision.page.id),
            inArray(sfSocialHandles.status, ['pending', 'rejected']),
          ),
        )
      await tx
        .delete(sfSocialPageAdmins)
        .where(eq(sfSocialPageAdmins.pageId, decision.page.id))
      await tx.delete(sfSocialPages).where(eq(sfSocialPages.id, decision.page.id))
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page|sf_social_handles|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/**
 * Staff (or draft owner) delete. Active: retire active handle, drop
 * pending/rejected, delete likes/admins/page; ledger stays. Draft: same as
 * deletePageDraft. Caller writes recordAdminAudit for staff only.
 */
async function persistDeletePage(
  tx: SocialDbTx,
  page: PageRecord,
  actorUserId: string,
  mode: 'draft' | 'active',
): Promise<void> {
  const now = new Date()
  if (mode === 'active') {
    await tx
      .update(sfSocialHandles)
      .set({
        status: 'retired',
        decidedByUserId: actorUserId.trim(),
        decidedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(sfSocialHandles.kind, 'page'),
          eq(sfSocialHandles.entityId, page.id),
          eq(sfSocialHandles.status, 'active'),
        ),
      )
  }
  await tx
    .delete(sfSocialHandles)
    .where(
      and(
        eq(sfSocialHandles.kind, 'page'),
        eq(sfSocialHandles.entityId, page.id),
        inArray(sfSocialHandles.status, ['pending', 'rejected']),
      ),
    )
  await tx
    .delete(sfSocialPageLikes)
    .where(eq(sfSocialPageLikes.pageId, page.id))
  await tx
    .delete(sfSocialPageAdmins)
    .where(eq(sfSocialPageAdmins.pageId, page.id))
  // Page reports have no keep rule (unlike post delete). Close open rows so
  // the queue does not keep an open report for a missing page. Resolve still
  // updates the same report id after this delete.
  await tx
    .update(sfSocialReports)
    .set({ status: 'dismissed', updatedAt: now })
    .where(
      and(eq(sfSocialReports.pageId, page.id), eq(sfSocialReports.status, 'open')),
    )
  await tx.delete(sfSocialPages).where(eq(sfSocialPages.id, page.id))
}

export async function deletePage(
  pageId: string,
  actorUserId: string,
  extras?: { staffOverride?: boolean; tx?: SocialDbTx },
): Promise<
  | { ok: true; page: PageRecord; mode: 'draft' | 'active' }
  | { ok: false; reason: PageRefuseReason }
> {
  const page = await findPage(pageId)
  const decision = decideDeletePage(page, actorUserId, extras)
  if (!decision.ok) return decision
  try {
    if (extras?.tx) {
      await persistDeletePage(extras.tx, decision.page, actorUserId, decision.mode)
    } else {
      await db.transaction(async (tx) => {
        await persistDeletePage(tx, decision.page, actorUserId, decision.mode)
      })
    }
  } catch (error) {
    if (extras?.tx) throw error
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page|sf_social_handles|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/**
 * Publish a draft. Cap check + status flip + ledger insert run together.
 * A second publish on an active page is idempotent (no second ledger row).
 */
export async function publishPage(
  input: PublishPageInput,
  extras?: { staffOverride?: boolean },
): Promise<PagePublishMutationResult> {
  const { loadSocialModuleSettings } = await import('./settings')
  const pack = await loadSocialModuleSettings()

  try {
    return await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(sfSocialPages)
        .where(eq(sfSocialPages.id, input.pageId.trim()))
        .limit(1)
      const page = rows[0] ? mapPage(rows[0]) : null
      const now = new Date()
      const recentPublishCount = await (async () => {
        const cutoff = new Date(now.getTime() - PAGE_PUBLISH_WINDOW_MS)
        try {
          const counts = await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(sfSocialPagePublishEvents)
            .where(
              and(
                eq(sfSocialPagePublishEvents.userId, input.actorUserId.trim()),
                gte(sfSocialPagePublishEvents.publishedAt, cutoff),
              ),
            )
          return Number(counts[0]?.count) || 0
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error)
          if (/sf_social_page_publish_events|does not exist|relation/i.test(msg)) {
            return 0
          }
          throw error
        }
      })()

      const nameTaken = page
        ? await storePageNameTaken(page.name, page.id, tx)
        : false
      const decision = decidePublishPage(page, input, {
        now,
        staffOverride: extras?.staffOverride,
        recentPublishCount,
        pagePublishesPer7Days: pack.settings.pagePublishesPer7Days,
        nameTaken,
      })
      if (!decision.ok) return decision
      if (decision.alreadyPublished) return decision

      await tx
        .update(sfSocialPages)
        .set({
          status: decision.page.status,
          publishedAt: decision.page.publishedAt,
          extensions: decision.page.extensions,
          updatedAt: decision.page.updatedAt,
        })
        .where(eq(sfSocialPages.id, decision.page.id))

      if (decision.publishEvent) {
        await tx.insert(sfSocialPagePublishEvents).values({
          id: decision.publishEvent.id,
          userId: decision.publishEvent.userId,
          pageId: decision.publishEvent.pageId,
          publishedAt: decision.publishEvent.publishedAt,
        })
      }
      return decision
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_page|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
}

export async function findPageHandleByHandle(
  handle: string,
): Promise<PageUrlHandleLookup | null> {
  const key = handle.trim().toLowerCase()
  if (!key) return null
  try {
    // Prefer a holding row (pending / active / retired). Rejected does not hold.
    const rows = await db
      .select()
      .from(sfSocialHandles)
      .where(
        and(
          eq(sfSocialHandles.kind, 'page'),
          eq(sfSocialHandles.handle, key),
          inArray(sfSocialHandles.status, ['pending', 'active', 'retired']),
        ),
      )
      .limit(1)
    const row = rows[0]
    if (!row) return null
    const status = row.status as SocialHandleStatus
    if (status !== 'pending' && status !== 'active' && status !== 'retired') {
      return null
    }
    return {
      kind: 'page',
      entityId: row.entityId,
      handle: row.handle,
      status,
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_handles|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

export async function findPendingPageHandle(
  entityId: string,
): Promise<SocialHandleRecord | null> {
  const id = entityId.trim()
  if (!id) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialHandles)
      .where(
        and(
          eq(sfSocialHandles.kind, 'page'),
          eq(sfSocialHandles.entityId, id),
          eq(sfSocialHandles.status, 'pending'),
        ),
      )
      .limit(1)
    return rows[0] ? mapHandleRow(rows[0]) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_handles|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

export async function countPendingPageHandlesForUser(userId: string): Promise<number> {
  const uid = userId.trim()
  if (!uid) return 0
  try {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(sfSocialHandles)
      .where(
        and(
          eq(sfSocialHandles.kind, 'page'),
          eq(sfSocialHandles.requesterUserId, uid),
          eq(sfSocialHandles.status, 'pending'),
        ),
      )
    return Number(rows[0]?.count) || 0
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_handles|does not exist|relation/i.test(msg)) return 0
    throw error
  }
}

/** Live availability check for the handle field (debounced client). */
export async function checkPageHandleAvailability(
  raw: string,
  opts?: { forPageId?: string },
): Promise<{ availability: HandleAvailability; handle?: string }> {
  const hold = await (async () => {
    const normalized = normalizeSocialHandle(raw)
    if (!normalized.ok) return null
    return findPageHandleByHandle(normalized.handle)
  })()
  return evaluateHandleAvailability(raw, {
    existing: hold
      ? { status: hold.status, entityId: hold.entityId }
      : null,
    forEntityId: opts?.forPageId,
  })
}

export type ClaimPageHandleResult =
  | {
      ok: true
      page: PageRecord
      mode: 'auto' | 'review'
      handle: string
      alreadyActive?: boolean
    }
  | {
      ok: false
      reason: PageHandleClaimRefuseReason
      availability?: HandleAvailability
    }

/**
 * Claim or change a page handle in one transaction. No recordAdminAudit for
 * the member request. Auto writes slug + active; review inserts pending.
 */
export async function claimPageHandle(
  input: { pageId: string; actorUserId: string; handle: string },
  extras?: { staffOverride?: boolean },
): Promise<ClaimPageHandleResult> {
  const { loadSocialModuleSettings } = await import('./settings')
  const pack = await loadSocialModuleSettings()

  try {
    const result = await db.transaction(async (tx) => {
      const pageRows = await tx
        .select()
        .from(sfSocialPages)
        .where(eq(sfSocialPages.id, input.pageId.trim()))
        .limit(1)
      const page = pageRows[0] ? mapPage(pageRows[0]) : null
      const now = new Date()

      const normalized = normalizeSocialHandle(input.handle)
      const handleKey = normalized.ok ? normalized.handle : input.handle.trim().toLowerCase()

      const holdRows = handleKey
        ? await tx
            .select()
            .from(sfSocialHandles)
            .where(
              and(
                eq(sfSocialHandles.kind, 'page'),
                eq(sfSocialHandles.handle, handleKey),
                inArray(sfSocialHandles.status, ['pending', 'active', 'retired']),
              ),
            )
            .limit(1)
        : []
      const hold = holdRows[0] ? mapHandleRow(holdRows[0]) : null

      const activeRows = page
        ? await tx
            .select()
            .from(sfSocialHandles)
            .where(
              and(
                eq(sfSocialHandles.kind, 'page'),
                eq(sfSocialHandles.entityId, page.id),
                eq(sfSocialHandles.status, 'active'),
              ),
            )
            .limit(1)
        : []
      const activeRow = activeRows[0] ? mapHandleRow(activeRows[0]) : null

      const pendingRows = page
        ? await tx
            .select()
            .from(sfSocialHandles)
            .where(
              and(
                eq(sfSocialHandles.kind, 'page'),
                eq(sfSocialHandles.entityId, page.id),
                eq(sfSocialHandles.status, 'pending'),
              ),
            )
            .limit(1)
        : []
      const pendingRow = pendingRows[0] ? mapHandleRow(pendingRows[0]) : null

      const pendingCountRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(sfSocialHandles)
        .where(
          and(
            eq(sfSocialHandles.kind, 'page'),
            eq(sfSocialHandles.requesterUserId, input.actorUserId.trim()),
            eq(sfSocialHandles.status, 'pending'),
          ),
        )
      const pendingCountForUser = Number(pendingCountRows[0]?.count) || 0

      const decision = decideClaimPageHandle(
        page,
        {
          pageId: input.pageId,
          actorUserId: input.actorUserId,
          handle: input.handle,
        },
        {
          now,
          staffOverride: extras?.staffOverride,
          approvalMode: pack.settings.pageHandleApprovalMode,
          existingHold: hold
            ? { status: hold.status, entityId: hold.entityId }
            : null,
          activeHandle: activeRow?.handle ?? null,
          pendingForPage: pendingRow,
          pendingCountForUser,
          pendingCap: pack.settings.pageHandlePendingPerUser,
          handleChangedAt: page?.handleChangedAt ?? null,
          changeIntervalDays: pack.settings.pageHandleChangeIntervalDays,
        },
      )

      if (!decision.ok) return decision
      if (!page) return { ok: false as const, reason: 'not_found' as const }

      if (decision.mode === 'review') {
        await tx.insert(sfSocialHandles).values({
          id: decision.pending.id,
          kind: decision.pending.kind,
          entityId: decision.pending.entityId,
          handle: decision.pending.handle,
          status: decision.pending.status,
          requesterUserId: decision.pending.requesterUserId,
          decidedByUserId: null,
          decidedAt: null,
          createdAt: decision.pending.createdAt,
          updatedAt: decision.pending.updatedAt,
        })
        return {
          ok: true as const,
          page,
          mode: 'review' as const,
          handle: decision.handle,
        }
      }

      if (decision.alreadyActive) {
        return {
          ok: true as const,
          page,
          mode: 'auto' as const,
          handle: decision.handle,
          alreadyActive: true,
        }
      }

      if (decision.retireHandle && activeRow) {
        await tx
          .update(sfSocialHandles)
          .set({
            status: 'retired',
            decidedByUserId: input.actorUserId.trim(),
            decidedAt: now,
            updatedAt: now,
          })
          .where(eq(sfSocialHandles.id, activeRow.id))
      }

      await tx.insert(sfSocialHandles).values({
        id: decision.active.id,
        kind: decision.active.kind,
        entityId: decision.active.entityId,
        handle: decision.active.handle,
        status: decision.active.status,
        requesterUserId: decision.active.requesterUserId,
        decidedByUserId: decision.active.decidedByUserId,
        decidedAt: decision.active.decidedAt,
        createdAt: decision.active.createdAt,
        updatedAt: decision.active.updatedAt,
      })

      const updatedPage: PageRecord = {
        ...page,
        slug: decision.pageSlug,
        handleChangedAt: decision.handleChangedAt,
        updatedAt: now,
      }
      await tx
        .update(sfSocialPages)
        .set({
          slug: updatedPage.slug,
          handleChangedAt: updatedPage.handleChangedAt,
          updatedAt: updatedPage.updatedAt,
        })
        .where(eq(sfSocialPages.id, page.id))

      return {
        ok: true as const,
        page: updatedPage,
        mode: 'auto' as const,
        handle: decision.handle,
      }
    })

    return result
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_handles_kind_handle_hold_uidx|duplicate|unique/i.test(msg)) {
      // Race between check and save — surface as taken.
      return { ok: false, reason: 'taken', availability: 'taken' }
    }
    if (/sf_social_page|sf_social_handles|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
}

/** Owner cancels a pending handle request (releases the hold). */
export async function cancelPageHandlePending(
  pageId: string,
  actorUserId: string,
  extras?: { staffOverride?: boolean },
): Promise<
  | { ok: true; page: PageRecord; pending: SocialHandleRecord }
  | { ok: false; reason: PageHandleClaimRefuseReason }
> {
  const page = await findPage(pageId)
  const pending = page ? await findPendingPageHandle(page.id) : null
  const decision = decideCancelPageHandlePending(page, pending, actorUserId, {
    staffOverride: extras?.staffOverride,
  })
  if (!decision.ok) return decision
  if (!page) return { ok: false, reason: 'not_found' }
  try {
    await db
      .update(sfSocialHandles)
      .set({
        status: decision.pending.status,
        decidedByUserId: decision.pending.decidedByUserId,
        decidedAt: decision.pending.decidedAt,
        updatedAt: decision.pending.updatedAt,
      })
      .where(eq(sfSocialHandles.id, decision.pending.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_handles|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return { ok: true, page, pending: decision.pending }
}

/** Owner / admin / staff update name, description, contact, or avatar on a page. */
export async function updatePageSettings(
  input: UpdatePageSettingsInput,
  extras?: { staffOverride?: boolean },
): Promise<PageMutationResult> {
  const [page, actorIsAdmin] = await Promise.all([
    findPage(input.pageId),
    isUserPageAdmin({ userId: input.actorUserId, pageId: input.pageId }),
  ])
  const nextName = input.name !== undefined ? input.name : (page?.name ?? '')
  const keepingOwn =
    page != null &&
    (input.name === undefined || pageNamesMatch(input.name, page.name))
  const nameTaken =
    input.name !== undefined && !keepingOwn
      ? await storePageNameTaken(nextName, input.pageId)
      : false
  const decision = decideUpdatePageSettings(page, actorIsAdmin, input, {
    staffOverride: extras?.staffOverride,
    nameTaken,
  })
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialPages)
      .set({
        name: decision.page.name,
        description: decision.page.description,
        email: decision.page.email,
        telephone: decision.page.telephone,
        website: decision.page.website,
        whatsapp: decision.page.whatsapp,
        tiktok: decision.page.tiktok,
        instagram: decision.page.instagram,
        avatarMediaId: decision.page.avatarMediaId,
        extensions: decision.page.extensions,
        updatedAt: decision.page.updatedAt,
      })
      .where(eq(sfSocialPages.id, decision.page.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_pages|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/**
 * Staff admin editor save. Caller writes recordAdminAudit (social.page.update).
 * Member paths must not call this.
 */
export async function adminUpdatePage(
  input: AdminUpdatePageInput,
  extras?: { staffOverride?: boolean },
): Promise<PageMutationResult> {
  const page = await findPage(input.pageId)
  const nextName = input.name !== undefined ? input.name : (page?.name ?? '')
  const keepingOwn =
    page != null &&
    (input.name === undefined || pageNamesMatch(input.name, page.name))
  const nameTaken =
    input.name !== undefined && !keepingOwn
      ? await storePageNameTaken(nextName, input.pageId)
      : false
  const decision = decideAdminUpdatePage(page, input, {
    staffOverride: extras?.staffOverride,
    nameTaken,
  })
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialPages)
      .set({
        name: decision.page.name,
        description: decision.page.description,
        email: decision.page.email,
        telephone: decision.page.telephone,
        website: decision.page.website,
        whatsapp: decision.page.whatsapp,
        tiktok: decision.page.tiktok,
        instagram: decision.page.instagram,
        categoryId: decision.page.categoryId,
        avatarMediaId: decision.page.avatarMediaId,
        coverMediaId: decision.page.coverMediaId,
        sitePageId: decision.page.sitePageId,
        extensions: decision.page.extensions,
        updatedAt: decision.page.updatedAt,
      })
      .where(eq(sfSocialPages.id, decision.page.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_pages|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/**
 * Staff approve a pending handle. Re-checks taken/reserved in the transaction.
 * Caller writes recordAdminAudit + slice 6 email trigger.
 */
export async function approvePageHandle(
  pageId: string,
  actorUserId: string,
): Promise<
  | {
      ok: true
      page: PageRecord
      handle: string
      pending: SocialHandleRecord
    }
  | { ok: false; reason: PageHandleClaimRefuseReason; availability?: HandleAvailability }
> {
  try {
    return await db.transaction(async (tx) => {
      const pageRows = await tx
        .select()
        .from(sfSocialPages)
        .where(eq(sfSocialPages.id, pageId.trim()))
        .limit(1)
      const page = pageRows[0] ? mapPage(pageRows[0]) : null
      const now = new Date()

      const pendingRows = page
        ? await tx
            .select()
            .from(sfSocialHandles)
            .where(
              and(
                eq(sfSocialHandles.kind, 'page'),
                eq(sfSocialHandles.entityId, page.id),
                eq(sfSocialHandles.status, 'pending'),
              ),
            )
            .limit(1)
        : []
      const pendingRow = pendingRows[0] ? mapHandleRow(pendingRows[0]) : null

      const handleKey = pendingRow?.handle?.trim().toLowerCase() || ''
      const holdRows = handleKey
        ? await tx
            .select()
            .from(sfSocialHandles)
            .where(
              and(
                eq(sfSocialHandles.kind, 'page'),
                eq(sfSocialHandles.handle, handleKey),
                inArray(sfSocialHandles.status, ['pending', 'active', 'retired']),
              ),
            )
            .limit(2)
        : []
      // Prefer a foreign hold when re-checking; same-entity pending is ok.
      const foreignHold =
        holdRows
          .map(mapHandleRow)
          .find((row) => row.entityId !== page?.id) ?? null
      const sameHold =
        holdRows.map(mapHandleRow).find((row) => row.entityId === page?.id) ??
        pendingRow

      const activeRows = page
        ? await tx
            .select()
            .from(sfSocialHandles)
            .where(
              and(
                eq(sfSocialHandles.kind, 'page'),
                eq(sfSocialHandles.entityId, page.id),
                eq(sfSocialHandles.status, 'active'),
              ),
            )
            .limit(1)
        : []
      const activeRow = activeRows[0] ? mapHandleRow(activeRows[0]) : null

      const decision = decideApprovePageHandle(page, pendingRow, actorUserId, {
        now,
        existingHold: foreignHold
          ? { status: foreignHold.status, entityId: foreignHold.entityId }
          : sameHold
            ? { status: sameHold.status, entityId: sameHold.entityId }
            : null,
        activeHandle: activeRow?.handle ?? null,
      })
      if (!decision.ok) return decision
      if (!page || !pendingRow) return { ok: false as const, reason: 'not_found' as const }

      if (decision.retireHandle && activeRow) {
        await tx
          .update(sfSocialHandles)
          .set({
            status: 'retired',
            decidedByUserId: actorUserId.trim(),
            decidedAt: now,
            updatedAt: now,
          })
          .where(eq(sfSocialHandles.id, activeRow.id))
      }

      await tx
        .update(sfSocialHandles)
        .set({
          handle: decision.active.handle,
          status: decision.active.status,
          decidedByUserId: decision.active.decidedByUserId,
          decidedAt: decision.active.decidedAt,
          updatedAt: decision.active.updatedAt,
        })
        .where(eq(sfSocialHandles.id, decision.active.id))

      const updatedPage: PageRecord = {
        ...page,
        slug: decision.pageSlug,
        handleChangedAt: decision.handleChangedAt,
        updatedAt: now,
      }
      await tx
        .update(sfSocialPages)
        .set({
          slug: updatedPage.slug,
          handleChangedAt: updatedPage.handleChangedAt,
          updatedAt: updatedPage.updatedAt,
        })
        .where(eq(sfSocialPages.id, page.id))

      return {
        ok: true as const,
        page: updatedPage,
        handle: decision.handle,
        pending: decision.active,
      }
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_handles_kind_handle_hold_uidx|duplicate|unique/i.test(msg)) {
      return { ok: false, reason: 'taken', availability: 'taken' }
    }
    if (/sf_social_page|sf_social_handles|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
}

/**
 * Staff reject a pending handle (releases the hold). Caller writes
 * recordAdminAudit + slice 6 email trigger.
 */
export async function rejectPageHandle(
  pageId: string,
  actorUserId: string,
): Promise<
  | { ok: true; page: PageRecord; pending: SocialHandleRecord }
  | { ok: false; reason: PageHandleClaimRefuseReason }
> {
  const page = await findPage(pageId)
  const pending = page ? await findPendingPageHandle(page.id) : null
  const decision = decideRejectPageHandle(page, pending, actorUserId)
  if (!decision.ok) return decision
  if (!page) return { ok: false, reason: 'not_found' }
  try {
    await db
      .update(sfSocialHandles)
      .set({
        status: decision.pending.status,
        decidedByUserId: decision.pending.decidedByUserId,
        decidedAt: decision.pending.decidedAt,
        updatedAt: decision.pending.updatedAt,
      })
      .where(eq(sfSocialHandles.id, decision.pending.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_handles|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return { ok: true, page, pending: decision.pending }
}

export async function findActivePageHandleValue(
  entityId: string,
): Promise<string | null> {
  const id = entityId.trim()
  if (!id) return null
  try {
    const rows = await db
      .select({ handle: sfSocialHandles.handle })
      .from(sfSocialHandles)
      .where(
        and(
          eq(sfSocialHandles.kind, 'page'),
          eq(sfSocialHandles.entityId, id),
          eq(sfSocialHandles.status, 'active'),
        ),
      )
      .limit(1)
    return rows[0]?.handle?.trim().toLowerCase() || null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_handles|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

/**
 * Resolve `/feed/p/[segment]` with the slice-1 URL law (id → handle → retired).
 */
export async function resolvePublicPageBySegment(
  segment: string,
  opts: {
    viewerUserId?: string
    staffCanOpenDraft?: boolean
  } = {},
): Promise<
  | { kind: 'page'; page: PageRecord; via: 'id' | 'active_handle' }
  | { kind: 'redirect'; to: string; status: 301 }
  | { kind: 'not_found' }
> {
  const { isPageIdShape } = await import('./handles')
  const raw = segment.trim()
  let decoded = raw
  try {
    decoded = decodeURIComponent(raw).trim()
  } catch {
    decoded = raw
  }
  if (!decoded) return { kind: 'not_found' }

  const pages = new Map<string, PageRecord>()
  const handles = new Map<string, PageUrlHandleLookup>()
  const activeByEntity = new Map<string, string>()

  if (isPageIdShape(decoded)) {
    const page = await findPage(decoded)
    if (page) pages.set(page.id, page)
  } else {
    const hold = await findPageHandleByHandle(decoded)
    if (hold) {
      handles.set(hold.handle.toLowerCase(), hold)
      const page = await findPage(hold.entityId)
      if (page) {
        pages.set(page.id, page)
        const active = await findActivePageHandleValue(page.id)
        if (active) activeByEntity.set(page.id, active)
      }
    }
  }

  const resolved = resolvePageUrlSegment(segment, {
    findPageById: (id) => {
      const page = pages.get(id)
      if (!page) return null
      return {
        id: page.id,
        status: page.status,
        ownerUserId: page.ownerUserId,
        slug: page.slug,
      }
    },
    findPageHandle: (handle) => handles.get(handle) ?? null,
    findActivePageHandle: (entityId) => activeByEntity.get(entityId) ?? null,
    viewerMayOpenDraft: (page) => {
      if (opts.staffCanOpenDraft) return true
      const viewer = opts.viewerUserId?.trim() || ''
      return Boolean(viewer) && page.ownerUserId === viewer
    },
  })

  if (resolved.kind === 'not_found') return { kind: 'not_found' }
  if (resolved.kind === 'redirect') return resolved
  const page = pages.get(resolved.page.id) ?? (await findPage(resolved.page.id))
  if (!page) return { kind: 'not_found' }
  return { kind: 'page', page, via: resolved.via }
}
