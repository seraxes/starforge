/**
 * product:social reports — abuse flags on a post (optional comment), a story,
 * a member, a group, or a page.
 *
 * A row names exactly one of those targets. commentId is optional and must
 * belong to that post.
 * One open row per reporter and target.
 * Create on a post requires canViewPost. Create on a story requires canViewStory.
 * A member report refuses self and an unknown member.
 * A group or page report requires the viewer can open that surface, and refuses
 * the owner. Resolve sets status hidden | dismissed.
 * hidden staff-hides a post or comment, deletes a story, group, or page, or
 * bans a member.
 * DB persistence lives in reports-store.ts.
 */

import {
  canViewPost,
  type CanViewPostContext,
  type PostRecord,
} from './posts'
import type { CommentRecord } from './comments'

export const REPORT_REASONS = ['spam', 'harassment', 'other'] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

export const REPORT_STATUSES = ['open', 'hidden', 'dismissed'] as const
export type ReportStatus = (typeof REPORT_STATUSES)[number]

export type ReportRecord = {
  id: string
  postId: string | null
  storyId: string | null
  /** Reported member. Null on post and story rows. */
  targetUserId: string | null
  /** Reported group. Null on other targets. */
  groupId: string | null
  /** Reported page. Null on other targets. */
  pageId: string | null
  commentId: string | null
  reporterUserId: string
  reason: ReportReason
  note: string | null
  status: ReportStatus
  createdAt: Date
  updatedAt: Date
}

export type ReportRefuseReason =
  | 'invalid'
  | 'no_post'
  | 'no_story'
  | 'no_member'
  | 'no_group'
  | 'no_page'
  | 'self'
  | 'invalid_reason'
  | 'cannot_view'
  | 'comment_not_found'
  | 'not_found'
  | 'not_open'
  | 'cannot_manage'
  | 'invalid_status'

export type ReportMutationResult =
  | { ok: true; report: ReportRecord }
  | { ok: false; reason: ReportRefuseReason }

export type ResolveReportInput = {
  actorUserId: string
  reportId: string
  /** hidden = hide content + close; dismissed = close without hide. */
  status: 'hidden' | 'dismissed' | string
}

export type CreateReportInput = {
  reporterUserId: string
  /** Required — a report always belongs to a post. */
  postId?: string | null
  commentId?: string | null
  reason?: string
  note?: string | null
}

export type ReportDecision =
  | { ok: true; write: 'insert' | 'update' | 'noop'; report: ReportRecord }
  | { ok: false; reason: ReportRefuseReason }

export function isReportReason(value: string): value is ReportReason {
  return (REPORT_REASONS as readonly string[]).includes(value)
}

export function isReportStatus(value: string): value is ReportStatus {
  return (REPORT_STATUSES as readonly string[]).includes(value)
}

function openReportMapKey(reporterUserId: string, postId: string): string {
  return `${reporterUserId}\0${postId}`
}

/**
 * Decide a new or updated open report row.
 * Callers pass canView; this does not re-derive it.
 * Named failure: missing / empty postId → no_post.
 */
export function decideCreateReport(
  currentOpen: ReportRecord | null,
  input: CreateReportInput,
  gates: {
    canView: boolean
    /** Present when commentId is set; null when missing. */
    comment: CommentRecord | null
  },
  opts?: {
    now?: Date
    newId?: () => string
    /** Pack enabledReportReasons. Omit → all catalog reasons. */
    enabledReasons?: readonly string[]
  },
): ReportDecision {
  const reporterUserId = input.reporterUserId.trim()
  if (!reporterUserId) return { ok: false, reason: 'invalid' }

  const postId = (input.postId ?? '').trim()
  if (!postId) return { ok: false, reason: 'no_post' }

  const reasonRaw = (input.reason ?? 'other').trim() || 'other'
  if (!isReportReason(reasonRaw)) return { ok: false, reason: 'invalid_reason' }
  if (
    opts?.enabledReasons &&
    !(opts.enabledReasons as readonly string[]).includes(reasonRaw)
  ) {
    return { ok: false, reason: 'invalid_reason' }
  }

  if (!gates.canView) return { ok: false, reason: 'cannot_view' }

  const commentId = input.commentId?.trim() || null
  if (commentId) {
    if (!gates.comment || gates.comment.id !== commentId) {
      return { ok: false, reason: 'comment_not_found' }
    }
    if (gates.comment.postId !== postId) {
      return { ok: false, reason: 'comment_not_found' }
    }
  }

  const noteRaw = input.note?.trim() || null
  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())

  if (currentOpen) {
    if (
      currentOpen.reporterUserId !== reporterUserId ||
      currentOpen.postId !== postId ||
      currentOpen.status !== 'open'
    ) {
      return { ok: false, reason: 'invalid' }
    }
    if (
      currentOpen.reason === reasonRaw &&
      currentOpen.commentId === commentId &&
      currentOpen.note === noteRaw
    ) {
      return { ok: true, write: 'noop', report: currentOpen }
    }
    // Unique open key — update the open row (do not insert a second).
    return {
      ok: true,
      write: 'update',
      report: {
        ...currentOpen,
        commentId,
        reason: reasonRaw,
        note: noteRaw,
        storyId: currentOpen.storyId ?? null,
        targetUserId: currentOpen.targetUserId ?? null,
        groupId: currentOpen.groupId ?? null,
        pageId: currentOpen.pageId ?? null,
        updatedAt: now,
      },
    }
  }

  return {
    ok: true,
    write: 'insert',
    report: {
      id: newId(),
      postId,
      storyId: null,
      targetUserId: null,
      groupId: null,
      pageId: null,
      commentId,
      reporterUserId,
      reason: reasonRaw,
      note: noteRaw,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    },
  }
}

export type CreateStoryReportInput = {
  reporterUserId: string
  storyId?: string | null
  reason?: string
  note?: string | null
}

/**
 * Open report on a story. One open row per reporter and story.
 * Abuse reasons refuse the author. `other` needs a note (something isn't working).
 * Missing story id → no_story. canView false → cannot_view.
 */
export function decideCreateStoryReport(
  currentOpen: ReportRecord | null,
  input: CreateStoryReportInput,
  gates: { canView: boolean; authorUserId: string },
  opts?: {
    now?: Date
    newId?: () => string
    enabledReasons?: readonly string[]
  },
): ReportDecision {
  const reporterUserId = input.reporterUserId.trim()
  const storyId = (input.storyId ?? '').trim()
  if (!reporterUserId) return { ok: false, reason: 'invalid' }
  if (!storyId) return { ok: false, reason: 'no_story' }

  const reasonRaw = (input.reason ?? 'other').trim() || 'other'
  if (!isReportReason(reasonRaw)) return { ok: false, reason: 'invalid_reason' }
  if (
    opts?.enabledReasons &&
    !(opts.enabledReasons as readonly string[]).includes(reasonRaw)
  ) {
    return { ok: false, reason: 'invalid_reason' }
  }

  const author = gates.authorUserId.trim()
  if (author && reporterUserId === author && reasonRaw !== 'other') {
    return { ok: false, reason: 'self' }
  }
  if (!gates.canView) return { ok: false, reason: 'cannot_view' }

  const noteRaw = input.note?.trim() || null
  if (reasonRaw === 'other' && !noteRaw) return { ok: false, reason: 'invalid' }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())

  if (currentOpen) {
    if (
      currentOpen.reporterUserId !== reporterUserId ||
      currentOpen.storyId !== storyId ||
      currentOpen.status !== 'open'
    ) {
      return { ok: false, reason: 'invalid' }
    }
    if (currentOpen.reason === reasonRaw && currentOpen.note === noteRaw) {
      return { ok: true, write: 'noop', report: currentOpen }
    }
    return {
      ok: true,
      write: 'update',
      report: {
        ...currentOpen,
        reason: reasonRaw,
        note: noteRaw,
        updatedAt: now,
      },
    }
  }

  return {
    ok: true,
    write: 'insert',
    report: {
      id: newId(),
      postId: null,
      storyId,
      targetUserId: null,
      groupId: null,
      pageId: null,
      commentId: null,
      reporterUserId,
      reason: reasonRaw,
      note: noteRaw,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    },
  }
}

export type CreateMemberReportInput = {
  reporterUserId: string
  targetUserId?: string | null
  reason?: string
  note?: string | null
}

/**
 * Open report on a member. One open row per reporter and member.
 * Missing target → no_member. Reporting yourself → self. Unknown member → no_member.
 */
export function decideCreateMemberReport(
  currentOpen: ReportRecord | null,
  input: CreateMemberReportInput,
  gates: { targetExists: boolean },
  opts?: {
    now?: Date
    newId?: () => string
    enabledReasons?: readonly string[]
  },
): ReportDecision {
  const reporterUserId = input.reporterUserId.trim()
  const targetUserId = (input.targetUserId ?? '').trim()
  if (!reporterUserId) return { ok: false, reason: 'invalid' }
  if (!targetUserId) return { ok: false, reason: 'no_member' }
  if (targetUserId === reporterUserId) return { ok: false, reason: 'self' }

  const reasonRaw = (input.reason ?? 'other').trim() || 'other'
  if (!isReportReason(reasonRaw)) return { ok: false, reason: 'invalid_reason' }
  if (
    opts?.enabledReasons &&
    !(opts.enabledReasons as readonly string[]).includes(reasonRaw)
  ) {
    return { ok: false, reason: 'invalid_reason' }
  }

  if (!gates.targetExists) return { ok: false, reason: 'no_member' }

  const noteRaw = input.note?.trim() || null
  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())

  if (currentOpen) {
    if (
      currentOpen.reporterUserId !== reporterUserId ||
      currentOpen.targetUserId !== targetUserId ||
      currentOpen.status !== 'open'
    ) {
      return { ok: false, reason: 'invalid' }
    }
    if (currentOpen.reason === reasonRaw && currentOpen.note === noteRaw) {
      return { ok: true, write: 'noop', report: currentOpen }
    }
    return {
      ok: true,
      write: 'update',
      report: {
        ...currentOpen,
        reason: reasonRaw,
        note: noteRaw,
        updatedAt: now,
      },
    }
  }

  return {
    ok: true,
    write: 'insert',
    report: {
      id: newId(),
      postId: null,
      storyId: null,
      targetUserId,
      groupId: null,
      pageId: null,
      commentId: null,
      reporterUserId,
      reason: reasonRaw,
      note: noteRaw,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    },
  }
}

export type CreateGroupReportInput = {
  reporterUserId: string
  groupId?: string | null
  reason?: string
  note?: string | null
}

/**
 * Open report on a group. One open row per reporter and group.
 * Missing group → no_group. Owner → self. Cannot open → cannot_view.
 */
export function decideCreateGroupReport(
  currentOpen: ReportRecord | null,
  input: CreateGroupReportInput,
  gates: { canView: boolean; ownerUserId: string },
  opts?: {
    now?: Date
    newId?: () => string
    enabledReasons?: readonly string[]
  },
): ReportDecision {
  const reporterUserId = input.reporterUserId.trim()
  const groupId = (input.groupId ?? '').trim()
  if (!reporterUserId) return { ok: false, reason: 'invalid' }
  if (!groupId) return { ok: false, reason: 'no_group' }

  const reasonRaw = (input.reason ?? 'other').trim() || 'other'
  if (!isReportReason(reasonRaw)) return { ok: false, reason: 'invalid_reason' }
  if (
    opts?.enabledReasons &&
    !(opts.enabledReasons as readonly string[]).includes(reasonRaw)
  ) {
    return { ok: false, reason: 'invalid_reason' }
  }

  const owner = gates.ownerUserId.trim()
  if (owner && reporterUserId === owner) return { ok: false, reason: 'self' }
  if (!gates.canView) return { ok: false, reason: 'cannot_view' }

  const noteRaw = input.note?.trim() || null
  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())

  if (currentOpen) {
    if (
      currentOpen.reporterUserId !== reporterUserId ||
      currentOpen.groupId !== groupId ||
      currentOpen.status !== 'open'
    ) {
      return { ok: false, reason: 'invalid' }
    }
    if (currentOpen.reason === reasonRaw && currentOpen.note === noteRaw) {
      return { ok: true, write: 'noop', report: currentOpen }
    }
    return {
      ok: true,
      write: 'update',
      report: {
        ...currentOpen,
        reason: reasonRaw,
        note: noteRaw,
        updatedAt: now,
      },
    }
  }

  return {
    ok: true,
    write: 'insert',
    report: {
      id: newId(),
      postId: null,
      storyId: null,
      targetUserId: null,
      groupId,
      pageId: null,
      commentId: null,
      reporterUserId,
      reason: reasonRaw,
      note: noteRaw,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    },
  }
}

export type CreatePageReportInput = {
  reporterUserId: string
  pageId?: string | null
  reason?: string
  note?: string | null
}

/**
 * Open report on a page. One open row per reporter and page.
 * Missing page → no_page. Owner → self. Cannot open → cannot_view.
 */
export function decideCreatePageReport(
  currentOpen: ReportRecord | null,
  input: CreatePageReportInput,
  gates: { canView: boolean; ownerUserId: string },
  opts?: {
    now?: Date
    newId?: () => string
    enabledReasons?: readonly string[]
  },
): ReportDecision {
  const reporterUserId = input.reporterUserId.trim()
  const pageId = (input.pageId ?? '').trim()
  if (!reporterUserId) return { ok: false, reason: 'invalid' }
  if (!pageId) return { ok: false, reason: 'no_page' }

  const reasonRaw = (input.reason ?? 'other').trim() || 'other'
  if (!isReportReason(reasonRaw)) return { ok: false, reason: 'invalid_reason' }
  if (
    opts?.enabledReasons &&
    !(opts.enabledReasons as readonly string[]).includes(reasonRaw)
  ) {
    return { ok: false, reason: 'invalid_reason' }
  }

  const owner = gates.ownerUserId.trim()
  if (owner && reporterUserId === owner) return { ok: false, reason: 'self' }
  if (!gates.canView) return { ok: false, reason: 'cannot_view' }

  const noteRaw = input.note?.trim() || null
  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())

  if (currentOpen) {
    if (
      currentOpen.reporterUserId !== reporterUserId ||
      currentOpen.pageId !== pageId ||
      currentOpen.status !== 'open'
    ) {
      return { ok: false, reason: 'invalid' }
    }
    if (currentOpen.reason === reasonRaw && currentOpen.note === noteRaw) {
      return { ok: true, write: 'noop', report: currentOpen }
    }
    return {
      ok: true,
      write: 'update',
      report: {
        ...currentOpen,
        reason: reasonRaw,
        note: noteRaw,
        updatedAt: now,
      },
    }
  }

  return {
    ok: true,
    write: 'insert',
    report: {
      id: newId(),
      postId: null,
      storyId: null,
      targetUserId: null,
      groupId: null,
      pageId,
      commentId: null,
      reporterUserId,
      reason: reasonRaw,
      note: noteRaw,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    },
  }
}

/**
 * Create / upsert an open report after resolving canViewPost for the post.
 * Missing post → no_post (named failure).
 */
export function createReportWithGates(
  currentOpen: ReportRecord | null,
  input: CreateReportInput,
  opts: {
    post: PostRecord | null
    comment: CommentRecord | null
    viewCtx: CanViewPostContext
    now?: Date
    newId?: () => string
  },
): ReportDecision {
  const postId = (input.postId ?? '').trim()
  if (!postId) return { ok: false, reason: 'no_post' }
  if (!opts.post || opts.post.id.trim() !== postId) {
    return { ok: false, reason: 'no_post' }
  }
  const canView = canViewPost(opts.post, opts.viewCtx)
  return decideCreateReport(
    currentOpen,
    input,
    { canView, comment: opts.comment },
    { now: opts.now, newId: opts.newId },
  )
}

export type ResolveReportDecision =
  | {
      ok: true
      report: ReportRecord
      /** When status is hidden — hide the post (no commentId). */
      hidePost: boolean
      /** When status is hidden and the report names a comment. */
      hideCommentId: string | null
      /** When status is hidden on a story report — delete that story. */
      removeStoryId: string | null
      /** When status is hidden on a member report — set bannedAt. */
      banUserId: string | null
      /** When status is hidden on a group report — delete that group. */
      removeGroupId: string | null
      /** When status is hidden on a page report — delete that page. */
      removePageId: string | null
    }
  | { ok: false; reason: ReportRefuseReason }

function resolveWithoutContent(report: ReportRecord): ResolveReportDecision {
  return {
    ok: true,
    report,
    hidePost: false,
    hideCommentId: null,
    removeStoryId: null,
    banUserId: null,
    removeGroupId: null,
    removePageId: null,
  }
}

/**
 * Resolve an open report (review queue).
 * Requires social.reports manage. Status must be hidden or dismissed.
 * hidden → caller also staff-hides a post or comment, deletes a story, group,
 * or page, or bans a member.
 */
export function decideResolveReport(
  current: ReportRecord | null,
  input: ResolveReportInput,
  gates: { canManageReports: boolean },
  opts?: { now?: Date },
): ResolveReportDecision {
  if (!current) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  if (!actor || current.id.trim() !== input.reportId.trim()) {
    return { ok: false, reason: 'invalid' }
  }
  if (!gates.canManageReports) return { ok: false, reason: 'cannot_manage' }
  if (current.status !== 'open') return { ok: false, reason: 'not_open' }

  const statusRaw = (input.status ?? '').trim()
  if (statusRaw !== 'hidden' && statusRaw !== 'dismissed') {
    return { ok: false, reason: 'invalid_status' }
  }

  const now = opts?.now ?? new Date()
  const report: ReportRecord = {
    ...current,
    status: statusRaw,
    updatedAt: now,
  }

  if (statusRaw === 'dismissed') {
    return resolveWithoutContent(report)
  }

  if (current.commentId) {
    return {
      ok: true,
      report,
      hidePost: false,
      hideCommentId: current.commentId,
      removeStoryId: null,
      banUserId: null,
      removeGroupId: null,
      removePageId: null,
    }
  }
  if (current.postId) {
    return {
      ok: true,
      report,
      hidePost: true,
      hideCommentId: null,
      removeStoryId: null,
      banUserId: null,
      removeGroupId: null,
      removePageId: null,
    }
  }
  if (current.storyId) {
    return {
      ok: true,
      report,
      hidePost: false,
      hideCommentId: null,
      removeStoryId: current.storyId,
      banUserId: null,
      removeGroupId: null,
      removePageId: null,
    }
  }
  if (current.targetUserId) {
    return {
      ok: true,
      report,
      hidePost: false,
      hideCommentId: null,
      removeStoryId: null,
      banUserId: current.targetUserId,
      removeGroupId: null,
      removePageId: null,
    }
  }
  if (current.groupId) {
    return {
      ok: true,
      report,
      hidePost: false,
      hideCommentId: null,
      removeStoryId: null,
      banUserId: null,
      removeGroupId: current.groupId,
      removePageId: null,
    }
  }
  if (current.pageId) {
    return {
      ok: true,
      report,
      hidePost: false,
      hideCommentId: null,
      removeStoryId: null,
      banUserId: null,
      removeGroupId: null,
      removePageId: current.pageId,
    }
  }
  return { ok: false, reason: 'invalid' }
}

/** In-memory reports with the same one-open-per-reporter-per-post rule. */
export function createReportMemory(opts?: {
  newId?: () => string
  now?: () => Date
}): {
  getOpen: (reporterUserId: string, postId: string) => ReportRecord | null
  get: (reportId: string) => ReportRecord | null
  listOpen: () => ReportRecord[]
  create: (
    input: CreateReportInput,
    gates: {
      post: PostRecord | null
      comment?: CommentRecord | null
      viewCtx: CanViewPostContext
    },
  ) => ReportMutationResult
  resolve: (
    input: ResolveReportInput,
    gates: { canManageReports: boolean },
  ) => ResolveReportDecision
} {
  const byId = new Map<string, ReportRecord>()
  const openByPair = new Map<string, string>()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const now = opts?.now ?? (() => new Date())

  function clearOpenIndex(report: ReportRecord) {
    if (!report.postId) return
    const key = openReportMapKey(report.reporterUserId, report.postId)
    if (openByPair.get(key) === report.id) openByPair.delete(key)
  }

  return {
    get: (reportId) => byId.get(reportId.trim()) ?? null,
    getOpen: (reporterUserId, postId) => {
      const reporter = reporterUserId.trim()
      const id = postId.trim()
      if (!reporter || !id) return null
      const openId = openByPair.get(openReportMapKey(reporter, id))
      return openId ? (byId.get(openId) ?? null) : null
    },
    listOpen: () =>
      [...byId.values()]
        .filter((row) => row.status === 'open')
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    create: (input, gates) => {
      const reporter = input.reporterUserId.trim()
      const postId = (input.postId ?? '').trim()
      const currentOpen =
        reporter && postId
          ? (() => {
              const openId = openByPair.get(openReportMapKey(reporter, postId))
              return openId ? (byId.get(openId) ?? null) : null
            })()
          : null
      const decision = createReportWithGates(currentOpen, input, {
        post: gates.post,
        comment: gates.comment ?? null,
        viewCtx: gates.viewCtx,
        now: now(),
        newId,
      })
      if (!decision.ok) return { ok: false, reason: decision.reason }
      if (decision.write === 'insert' || decision.write === 'update') {
        byId.set(decision.report.id, decision.report)
        if (decision.report.status === 'open' && decision.report.postId) {
          openByPair.set(
            openReportMapKey(decision.report.reporterUserId, decision.report.postId),
            decision.report.id,
          )
        }
      }
      return { ok: true, report: decision.report }
    },
    resolve: (input, gates) => {
      const current = byId.get(input.reportId.trim()) ?? null
      const decision = decideResolveReport(current, input, gates, { now: now() })
      if (!decision.ok) return decision
      byId.set(decision.report.id, decision.report)
      if (decision.report.status !== 'open') {
        clearOpenIndex(decision.report)
      }
      return decision
    },
  }
}
