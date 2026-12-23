/**
 * Store-level report resolve: content write and close share one transaction.
 */

import assert from 'node:assert/strict'
import { beforeEach, describe, it, mock } from 'node:test'

const NOW = new Date('2026-12-23T13:00:00.000Z')

type ReportRow = {
  id: string
  postId: string | null
  storyId: string | null
  targetUserId: string | null
  commentId: string | null
  reporterUserId: string
  reason: string
  note: string | null
  status: string
  createdAt: Date
  updatedAt: Date
}

let reportRow: ReportRow
let hideShouldFail = false
let hideCalls = 0
let commentHideCalls = 0
let removeCalls = 0
let banCalls = 0
let lastHideTx: unknown = null
let lastCommentHideTx: unknown = null
let lastRemoveTx: unknown = null
let lastBanTx: unknown = null

function openPostReport(): ReportRow {
  return {
    id: 'rpt-post',
    postId: 'post-1',
    storyId: null,
    targetUserId: null,
    commentId: null,
    reporterUserId: 'bob',
    reason: 'spam',
    note: null,
    status: 'open',
    createdAt: NOW,
    updatedAt: NOW,
  }
}

function selectChain(rows: unknown[]) {
  const chain = {
    from: () => chain,
    where: () => chain,
    limit: async () => rows,
  }
  return chain
}

function mockNamed(specifier: string, exports: Record<string, unknown>) {
  mock.module(specifier, { exports } as unknown as Parameters<typeof mock.module>[1])
}

mockNamed('@/core/db', {
  db: {
    select: () => selectChain([reportRow]),
    transaction: async (fn: (tx: unknown) => Promise<void>) => {
      const snapshot = {
        status: reportRow.status,
      }
      const tx = {
        update: () => ({
          set: (vals: { status?: string; updatedAt?: Date }) => ({
            where: async () => {
              if (vals.status) reportRow = { ...reportRow, status: vals.status }
              if (vals.updatedAt) reportRow = { ...reportRow, updatedAt: vals.updatedAt }
            },
          }),
        }),
      }
      try {
        await fn(tx)
      } catch (error) {
        reportRow = { ...reportRow, status: snapshot.status }
        throw error
      }
    },
  },
})

mockNamed('./posts-store', {
  findPost: async () => null,
  canViewerSeePost: async () => true,
  setPostStaffHidden: async (_input: unknown, gates: { tx?: unknown }) => {
    hideCalls += 1
    lastHideTx = gates.tx ?? null
    if (hideShouldFail) return { ok: false, reason: 'invalid' }
    return { ok: true, post: { id: 'post-1', staffHidden: true } }
  },
})

mockNamed('./comments-store', {
  findComment: async () => null,
  setCommentStaffHidden: async (_input: unknown, gates: { tx?: unknown }) => {
    commentHideCalls += 1
    lastCommentHideTx = gates.tx ?? null
    return { ok: true, comment: { id: 'c-1', staffHidden: true } }
  },
})

mockNamed('./stories-store', {
  findStory: async () => null,
  viewerCanSeeStory: async () => false,
  deleteStory: async (_input: unknown, gates?: { tx?: unknown }) => {
    removeCalls += 1
    lastRemoveTx = gates?.tx ?? null
    return { ok: true, storyId: 'story-1' }
  },
})

mockNamed('./members-store', {
  banMember: async (_input: unknown, gates: { tx?: unknown }) => {
    banCalls += 1
    lastBanTx = gates.tx ?? null
    return { ok: true, member: { userId: 'alice', bannedAt: NOW } }
  },
})

const { resolveReport } = await import('./reports-store')

describe('report resolve store', () => {
  beforeEach(() => {
    reportRow = openPostReport()
    hideShouldFail = false
    hideCalls = 0
    commentHideCalls = 0
    removeCalls = 0
    banCalls = 0
    lastHideTx = null
    lastCommentHideTx = null
    lastRemoveTx = null
    lastBanTx = null
  })

  it('staff-hides a post and closes the report together (success path)', async () => {
    const result = await resolveReport(
      { actorUserId: 'mod', reportId: 'rpt-post', status: 'hidden' },
      { canManageReports: true, canManagePosts: true },
    )
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.report.status, 'hidden')
    assert.equal(result.hidePost, true)
    assert.equal(hideCalls, 1)
    assert.ok(lastHideTx)
    assert.equal(reportRow.status, 'hidden')
  })

  it('staff-hides a comment and closes the report together (success path)', async () => {
    reportRow = {
      ...openPostReport(),
      id: 'rpt-comment',
      commentId: 'c-1',
    }
    const result = await resolveReport(
      { actorUserId: 'mod', reportId: 'rpt-comment', status: 'hidden' },
      { canManageReports: true, canManagePosts: true },
    )
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.hideCommentId, 'c-1')
    assert.equal(commentHideCalls, 1)
    assert.ok(lastCommentHideTx)
    assert.equal(hideCalls, 0)
    assert.equal(reportRow.status, 'hidden')
  })

  it('removes a story and closes the report together (success path)', async () => {
    reportRow = {
      ...openPostReport(),
      id: 'rpt-story',
      postId: null,
      storyId: 'story-1',
    }
    const result = await resolveReport(
      { actorUserId: 'mod', reportId: 'rpt-story', status: 'hidden' },
      { canManageReports: true, canManagePosts: true },
    )
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.removeStoryId, 'story-1')
    assert.equal(removeCalls, 1)
    assert.ok(lastRemoveTx)
    assert.equal(hideCalls, 0)
    assert.equal(reportRow.status, 'hidden')
  })

  it('bans a member and closes the report together (success path)', async () => {
    reportRow = {
      ...openPostReport(),
      id: 'rpt-member',
      postId: null,
      targetUserId: 'alice',
    }
    const result = await resolveReport(
      { actorUserId: 'mod', reportId: 'rpt-member', status: 'hidden' },
      { canManageReports: true, canManagePosts: true },
    )
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.banUserId, 'alice')
    assert.equal(banCalls, 1)
    assert.ok(lastBanTx)
    assert.equal(hideCalls, 0)
    assert.equal(reportRow.status, 'hidden')
  })

  it('refuses resolve without reports manage (failure path)', async () => {
    const result = await resolveReport(
      { actorUserId: 'mod', reportId: 'rpt-post', status: 'hidden' },
      { canManageReports: false, canManagePosts: true },
    )
    assert.deepEqual(result, { ok: false, reason: 'cannot_manage' })
    assert.equal(hideCalls, 0)
    assert.equal(reportRow.status, 'open')
  })

  it('rolls back the resolve when hide fails (failure path)', async () => {
    hideShouldFail = true
    const result = await resolveReport(
      { actorUserId: 'mod', reportId: 'rpt-post', status: 'hidden' },
      { canManageReports: true, canManagePosts: true },
    )
    assert.deepEqual(result, { ok: false, reason: 'invalid' })
    assert.equal(hideCalls, 1)
    assert.equal(reportRow.status, 'open')
  })
})
