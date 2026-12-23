/**
 * product:social report persistence (sf_social_reports).
 * A row names a post (optional commentId on that post), a story, a member,
 * a group, or a page.
 * One open row per reporter and target — second flag updates that row.
 */

import 'server-only'

import { and, asc, count, eq } from 'drizzle-orm'

import { db } from '@/core/db'
import { sfUsers } from '@/core/db/schema'

import { findComment, setCommentStaffHidden } from './comments-store'
import { groupVisibleToViewer } from './groups'
import { deleteGroup, findGroup } from './groups-store'
import { banMember } from './members-store'
import { pageVisibleToViewer } from './pages'
import { deletePage, findPage } from './pages-store'
import { canViewerSeePost, findPost, setPostStaffHidden } from './posts-store'
import {
  decideCreateGroupReport,
  decideCreateMemberReport,
  decideCreatePageReport,
  decideCreateReport,
  decideCreateStoryReport,
  decideResolveReport,
  isReportReason,
  isReportStatus,
  type CreateGroupReportInput,
  type CreateMemberReportInput,
  type CreatePageReportInput,
  type CreateReportInput,
  type ReportMutationResult,
  type ReportRecord,
  type ReportRefuseReason,
  type ResolveReportDecision,
  type ResolveReportInput,
} from './reports'
import { sfSocialReports } from '@/modules/social/schema'
import { viewerMayModerateSocialContent } from './staff-grant'
import { deleteStory, findStory, viewerCanSeeStory } from './stories-store'
import { isStoryExpired } from './stories'

function mapRow(row: typeof sfSocialReports.$inferSelect): ReportRecord | null {
  if (!isReportReason(row.reason) || !isReportStatus(row.status)) return null
  return {
    id: row.id,
    postId: row.postId,
    storyId: row.storyId,
    targetUserId: row.targetUserId,
    groupId: row.groupId,
    pageId: row.pageId,
    commentId: row.commentId,
    reporterUserId: row.reporterUserId,
    reason: row.reason,
    note: row.note,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function findReport(reportId: string): Promise<ReportRecord | null> {
  const id = reportId.trim()
  if (!id) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialReports)
      .where(eq(sfSocialReports.id, id))
      .limit(1)
    return rows[0] ? mapRow(rows[0]) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

export async function findOpenReport(
  reporterUserId: string,
  postId: string,
): Promise<ReportRecord | null> {
  const reporter = reporterUserId.trim()
  const id = postId.trim()
  if (!reporter || !id) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialReports)
      .where(
        and(
          eq(sfSocialReports.reporterUserId, reporter),
          eq(sfSocialReports.postId, id),
          eq(sfSocialReports.status, 'open'),
        ),
      )
      .limit(1)
    return rows[0] ? mapRow(rows[0]) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

/**
 * Create or update an open report.
 * Named failure: missing postId or unknown post → no_post.
 * Refuses when canViewPost denies (including block).
 */
export async function createReport(
  input: CreateReportInput,
  extras?: {
    view?: Parameters<typeof canViewerSeePost>[2]
  },
): Promise<ReportMutationResult> {
  const reporter = input.reporterUserId.trim()
  if (!reporter) return { ok: false, reason: 'invalid' }

  const postId = (input.postId ?? '').trim()
  if (!postId) return { ok: false, reason: 'no_post' }

  const post = await findPost(postId)
  if (!post) return { ok: false, reason: 'no_post' }

  const commentId = input.commentId?.trim() || null
  const comment = commentId ? await findComment(commentId) : null

  const canView = await canViewerSeePost(reporter, post, extras?.view)
  const currentOpen = await findOpenReport(reporter, postId)
  const { loadSocialModuleSettings } = await import('./settings')
  const { shouldAutoHideFromOpenReports } = await import('./pack-settings')
  const pack = await loadSocialModuleSettings()
  const decision = decideCreateReport(
    currentOpen,
    input,
    { canView, comment },
    { enabledReasons: pack.settings.enabledReportReasons },
  )
  if (!decision.ok) return { ok: false, reason: decision.reason }

  if (decision.write === 'noop') {
    return { ok: true, report: decision.report }
  }

  const next = decision.report
  try {
    if (decision.write === 'insert') {
      await db.insert(sfSocialReports).values({
        id: next.id,
        postId: next.postId,
        commentId: next.commentId,
        reporterUserId: next.reporterUserId,
        reason: next.reason,
        note: next.note,
        status: next.status,
        createdAt: next.createdAt,
        updatedAt: next.updatedAt,
      })
    } else {
      await db
        .update(sfSocialReports)
        .set({
          commentId: next.commentId,
          reason: next.reason,
          note: next.note,
          updatedAt: next.updatedAt,
        })
        .where(eq(sfSocialReports.id, next.id))
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  const openCount = await countOpenReportsForPost(postId)
  if (
    shouldAutoHideFromOpenReports(
      openCount,
      pack.settings.autoHideOpenReportThreshold,
    ) &&
    !post.staffHidden
  ) {
    await setPostStaffHidden(
      {
        actorUserId: reporter,
        postId,
        staffHidden: true,
      },
      { canManagePosts: true },
    )
  }

  const stored = await findReport(next.id)
  return stored ? { ok: true, report: stored } : { ok: true, report: next }
}

/** Open story report for this reporter, if one is still open. */
export async function findOpenStoryReport(
  reporterUserId: string,
  storyId: string,
): Promise<ReportRecord | null> {
  const reporter = reporterUserId.trim()
  const id = storyId.trim()
  if (!reporter || !id) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialReports)
      .where(
        and(
          eq(sfSocialReports.reporterUserId, reporter),
          eq(sfSocialReports.storyId, id),
          eq(sfSocialReports.status, 'open'),
        ),
      )
      .limit(1)
    return rows[0] ? mapRow(rows[0]) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

/**
 * Create or update an open story report.
 * Missing or unviewable story → no_story / cannot_view.
 * Author cannot file spam or harassment on their own story.
 */
export async function createStoryReport(input: {
  reporterUserId: string
  storyId: string
  reason?: string
  note?: string | null
}): Promise<ReportMutationResult> {
  const reporter = input.reporterUserId.trim()
  const storyId = input.storyId.trim()
  if (!reporter || !storyId) {
    return { ok: false, reason: storyId ? 'invalid' : 'no_story' }
  }

  const row = await findStory(storyId)
  if (!row || isStoryExpired(row, new Date())) {
    return { ok: false, reason: 'no_story' }
  }
  const visible = await viewerCanSeeStory(reporter, storyId)
  const { loadSocialModuleSettings } = await import('./settings')
  const pack = await loadSocialModuleSettings()
  const currentOpen = await findOpenStoryReport(reporter, storyId)
  const decision = decideCreateStoryReport(
    currentOpen,
    input,
    { canView: Boolean(visible), authorUserId: row.authorUserId },
    { enabledReasons: pack.settings.enabledReportReasons },
  )
  if (!decision.ok) return { ok: false, reason: decision.reason }
  if (decision.write === 'noop') return { ok: true, report: decision.report }

  const next = decision.report
  try {
    if (decision.write === 'insert') {
      await db.insert(sfSocialReports).values({
        id: next.id,
        postId: null,
        storyId: next.storyId,
        commentId: null,
        reporterUserId: next.reporterUserId,
        reason: next.reason,
        note: next.note,
        status: next.status,
        createdAt: next.createdAt,
        updatedAt: next.updatedAt,
      })
    } else {
      await db
        .update(sfSocialReports)
        .set({
          reason: next.reason,
          note: next.note,
          updatedAt: next.updatedAt,
        })
        .where(eq(sfSocialReports.id, next.id))
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  const stored = await findReport(next.id)
  return stored ? { ok: true, report: stored } : { ok: true, report: next }
}

/** Open member report for this reporter, if one is still open. */
export async function findOpenMemberReport(
  reporterUserId: string,
  targetUserId: string,
): Promise<ReportRecord | null> {
  const reporter = reporterUserId.trim()
  const target = targetUserId.trim()
  if (!reporter || !target) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialReports)
      .where(
        and(
          eq(sfSocialReports.reporterUserId, reporter),
          eq(sfSocialReports.targetUserId, target),
          eq(sfSocialReports.status, 'open'),
        ),
      )
      .limit(1)
    return rows[0] ? mapRow(rows[0]) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

async function memberUserExists(userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: sfUsers.id })
    .from(sfUsers)
    .where(eq(sfUsers.id, userId))
    .limit(1)
  return rows.length > 0
}

/**
 * Create or update an open member report.
 * Missing or unknown member → no_member. Reporting yourself → self.
 */
export async function createMemberReport(
  input: CreateMemberReportInput,
): Promise<ReportMutationResult> {
  const reporter = input.reporterUserId.trim()
  const target = (input.targetUserId ?? '').trim()
  if (!reporter) return { ok: false, reason: 'invalid' }
  if (!target) return { ok: false, reason: 'no_member' }
  if (target === reporter) return { ok: false, reason: 'self' }

  const targetExists = await memberUserExists(target)
  const { loadSocialModuleSettings } = await import('./settings')
  const pack = await loadSocialModuleSettings()
  const currentOpen = await findOpenMemberReport(reporter, target)
  const decision = decideCreateMemberReport(
    currentOpen,
    input,
    { targetExists },
    { enabledReasons: pack.settings.enabledReportReasons },
  )
  if (!decision.ok) return { ok: false, reason: decision.reason }
  if (decision.write === 'noop') return { ok: true, report: decision.report }

  const next = decision.report
  try {
    if (decision.write === 'insert') {
      await db.insert(sfSocialReports).values({
        id: next.id,
        postId: null,
        storyId: null,
        targetUserId: next.targetUserId,
        commentId: null,
        reporterUserId: next.reporterUserId,
        reason: next.reason,
        note: next.note,
        status: next.status,
        createdAt: next.createdAt,
        updatedAt: next.updatedAt,
      })
    } else {
      await db
        .update(sfSocialReports)
        .set({
          reason: next.reason,
          note: next.note,
          updatedAt: next.updatedAt,
        })
        .where(eq(sfSocialReports.id, next.id))
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  const stored = await findReport(next.id)
  return stored ? { ok: true, report: stored } : { ok: true, report: next }
}

/** Open group report for this reporter, if one is still open. */
export async function findOpenGroupReport(
  reporterUserId: string,
  groupId: string,
): Promise<ReportRecord | null> {
  const reporter = reporterUserId.trim()
  const id = groupId.trim()
  if (!reporter || !id) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialReports)
      .where(
        and(
          eq(sfSocialReports.reporterUserId, reporter),
          eq(sfSocialReports.groupId, id),
          eq(sfSocialReports.status, 'open'),
        ),
      )
      .limit(1)
    return rows[0] ? mapRow(rows[0]) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

/**
 * Create or update an open group report.
 * Missing group → no_group. Owner → self. Cannot open → cannot_view.
 */
export async function createGroupReport(
  input: CreateGroupReportInput,
): Promise<ReportMutationResult> {
  const reporter = input.reporterUserId.trim()
  const groupId = (input.groupId ?? '').trim()
  if (!reporter) return { ok: false, reason: 'invalid' }
  if (!groupId) return { ok: false, reason: 'no_group' }

  const group = await findGroup(groupId)
  if (!group) return { ok: false, reason: 'no_group' }

  const staff = await viewerMayModerateSocialContent(reporter)
  const canView = groupVisibleToViewer(group, reporter, staff)
  const { loadSocialModuleSettings } = await import('./settings')
  const pack = await loadSocialModuleSettings()
  const currentOpen = await findOpenGroupReport(reporter, groupId)
  const decision = decideCreateGroupReport(
    currentOpen,
    input,
    { canView, ownerUserId: group.ownerUserId },
    { enabledReasons: pack.settings.enabledReportReasons },
  )
  if (!decision.ok) return { ok: false, reason: decision.reason }
  if (decision.write === 'noop') return { ok: true, report: decision.report }

  const next = decision.report
  try {
    if (decision.write === 'insert') {
      await db.insert(sfSocialReports).values({
        id: next.id,
        postId: null,
        storyId: null,
        targetUserId: null,
        groupId: next.groupId,
        pageId: null,
        commentId: null,
        reporterUserId: next.reporterUserId,
        reason: next.reason,
        note: next.note,
        status: next.status,
        createdAt: next.createdAt,
        updatedAt: next.updatedAt,
      })
    } else {
      await db
        .update(sfSocialReports)
        .set({
          reason: next.reason,
          note: next.note,
          updatedAt: next.updatedAt,
        })
        .where(eq(sfSocialReports.id, next.id))
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  const stored = await findReport(next.id)
  return stored ? { ok: true, report: stored } : { ok: true, report: next }
}

/** Open page report for this reporter, if one is still open. */
export async function findOpenPageReport(
  reporterUserId: string,
  pageId: string,
): Promise<ReportRecord | null> {
  const reporter = reporterUserId.trim()
  const id = pageId.trim()
  if (!reporter || !id) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialReports)
      .where(
        and(
          eq(sfSocialReports.reporterUserId, reporter),
          eq(sfSocialReports.pageId, id),
          eq(sfSocialReports.status, 'open'),
        ),
      )
      .limit(1)
    return rows[0] ? mapRow(rows[0]) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

/**
 * Create or update an open page report.
 * Missing page → no_page. Owner → self. Cannot open → cannot_view.
 */
export async function createPageReport(
  input: CreatePageReportInput,
): Promise<ReportMutationResult> {
  const reporter = input.reporterUserId.trim()
  const pageId = (input.pageId ?? '').trim()
  if (!reporter) return { ok: false, reason: 'invalid' }
  if (!pageId) return { ok: false, reason: 'no_page' }

  const page = await findPage(pageId)
  if (!page) return { ok: false, reason: 'no_page' }

  const staff = await viewerMayModerateSocialContent(reporter)
  const canView = pageVisibleToViewer(page, reporter, staff)
  const { loadSocialModuleSettings } = await import('./settings')
  const pack = await loadSocialModuleSettings()
  const currentOpen = await findOpenPageReport(reporter, pageId)
  const decision = decideCreatePageReport(
    currentOpen,
    input,
    { canView, ownerUserId: page.ownerUserId },
    { enabledReasons: pack.settings.enabledReportReasons },
  )
  if (!decision.ok) return { ok: false, reason: decision.reason }
  if (decision.write === 'noop') return { ok: true, report: decision.report }

  const next = decision.report
  try {
    if (decision.write === 'insert') {
      await db.insert(sfSocialReports).values({
        id: next.id,
        postId: null,
        storyId: null,
        targetUserId: null,
        groupId: null,
        pageId: next.pageId,
        commentId: null,
        reporterUserId: next.reporterUserId,
        reason: next.reason,
        note: next.note,
        status: next.status,
        createdAt: next.createdAt,
        updatedAt: next.updatedAt,
      })
    } else {
      await db
        .update(sfSocialReports)
        .set({
          reason: next.reason,
          note: next.note,
          updatedAt: next.updatedAt,
        })
        .where(eq(sfSocialReports.id, next.id))
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  const stored = await findReport(next.id)
  return stored ? { ok: true, report: stored } : { ok: true, report: next }
}

/** Open report rows for one post (auto-hide threshold). */
export async function countOpenReportsForPost(postId: string): Promise<number> {
  const id = postId.trim()
  if (!id) return 0
  try {
    const rows = await db
      .select({ value: count() })
      .from(sfSocialReports)
      .where(
        and(eq(sfSocialReports.postId, id), eq(sfSocialReports.status, 'open')),
      )
    return Number(rows[0]?.value ?? 0)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) return 0
    throw error
  }
}

/** Open reports for the review queue (oldest first). */
export async function listOpenReports(opts?: {
  limit?: number
}): Promise<ReportRecord[]> {
  const limit = Math.min(Math.max(opts?.limit ?? 100, 1), 500)
  try {
    const rows = await db
      .select()
      .from(sfSocialReports)
      .where(eq(sfSocialReports.status, 'open'))
      .orderBy(asc(sfSocialReports.createdAt))
      .limit(limit)
    return rows.map(mapRow).filter((row): row is ReportRecord => row != null)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

function contentRefuseReason(reason: string): ReportRefuseReason {
  if (reason === 'cannot_manage' || reason === 'not_author') return 'cannot_manage'
  if (reason === 'not_found') return 'not_found'
  return 'invalid'
}

class ResolveContentError extends Error {
  readonly reason: ReportRefuseReason
  constructor(reason: ReportRefuseReason) {
    super(reason)
    this.reason = reason
  }
}

/**
 * Resolve an open report. Requires social.reports manage.
 * status hidden → staff-hides a post or comment, deletes a story, group, or page,
 * or bans a member, and closes the report in one transaction. A failed content
 * write rolls back the resolve.
 */
export async function resolveReport(
  input: ResolveReportInput,
  gates: { canManageReports: boolean; canManagePosts?: boolean },
): Promise<ResolveReportDecision> {
  const current = await findReport(input.reportId)
  const decision = decideResolveReport(current, input, {
    canManageReports: gates.canManageReports,
  })
  if (!decision.ok) return decision

  const next = decision.report
  const canManagePosts = gates.canManagePosts ?? gates.canManageReports
  try {
    await db.transaction(async (tx) => {
      if (decision.hidePost && next.postId) {
        const hidden = await setPostStaffHidden(
          {
            actorUserId: input.actorUserId,
            postId: next.postId,
            staffHidden: true,
          },
          { canManagePosts, tx },
        )
        if (!hidden.ok) throw new ResolveContentError(contentRefuseReason(hidden.reason))
      } else if (decision.hideCommentId) {
        const hidden = await setCommentStaffHidden(
          {
            actorUserId: input.actorUserId,
            commentId: decision.hideCommentId,
            staffHidden: true,
          },
          { canManagePosts, tx },
        )
        if (!hidden.ok) throw new ResolveContentError(contentRefuseReason(hidden.reason))
      } else if (decision.removeStoryId) {
        const removed = await deleteStory(
          {
            actorUserId: input.actorUserId,
            storyId: decision.removeStoryId,
          },
          { canManagePosts, tx },
        )
        if (!removed.ok) throw new ResolveContentError(contentRefuseReason(removed.reason))
      } else if (decision.banUserId) {
        const banned = await banMember(
          {
            actorUserId: input.actorUserId,
            userId: decision.banUserId,
          },
          { canManageReports: gates.canManageReports, tx },
        )
        if (!banned.ok) throw new ResolveContentError(contentRefuseReason(banned.reason))
      } else if (decision.removeGroupId) {
        const removed = await deleteGroup(
          {
            actorUserId: input.actorUserId,
            groupId: decision.removeGroupId,
          },
          { staffOverride: true, tx },
        )
        if (!removed.ok) throw new ResolveContentError(contentRefuseReason(removed.reason))
      } else if (decision.removePageId) {
        const removed = await deletePage(decision.removePageId, input.actorUserId, {
          staffOverride: true,
          tx,
        })
        if (!removed.ok) throw new ResolveContentError(contentRefuseReason(removed.reason))
      }

      await tx
        .update(sfSocialReports)
        .set({
          status: next.status,
          updatedAt: next.updatedAt,
        })
        .where(eq(sfSocialReports.id, next.id))
    })
  } catch (error) {
    if (error instanceof ResolveContentError) {
      return { ok: false, reason: error.reason }
    }
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_reports|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  const stored = await findReport(next.id)
  return {
    ok: true,
    report: stored ?? next,
    hidePost: decision.hidePost,
    hideCommentId: decision.hideCommentId,
    removeStoryId: decision.removeStoryId,
    banUserId: decision.banUserId,
    removeGroupId: decision.removeGroupId,
    removePageId: decision.removePageId,
  }
}
