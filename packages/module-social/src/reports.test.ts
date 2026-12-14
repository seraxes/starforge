import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createCommentMemory } from './comments'
import {
  createReportMemory,
  decideCreateMemberReport,
  decideCreateReport,
  decideCreateStoryReport,
  type ReportRecord,
} from './reports'
import {
  createPostMemory,
  type CanViewPostContext,
  type PostRecord,
} from './posts'

function viewCtx(
  overrides: Partial<CanViewPostContext> = {},
): CanViewPostContext {
  return {
    viewerUserId: 'bob',
    areFriends: true,
    isBlocked: false,
    authorHidden: false,
    isGroupMember: false,
    isPageLiker: false,
    isPageAdmin: false,
    canManagePosts: false,
    ...overrides,
  }
}

function publicPost(authorUserId = 'alice'): PostRecord {
  const posts = createPostMemory({
    newId: () => 'post-1',
    now: () => new Date('2026-11-19T21:00:00.000Z'),
  })
  const created = posts.create({
    authorUserId,
    body: 'hello',
    audience: 'public',
  })
  assert.equal(created.ok, true)
  if (!created.ok) throw new Error('expected post')
  return created.post
}

describe('reports', () => {
  it('creates an open report on a visible post (success path)', () => {
    const post = publicPost()
    const reports = createReportMemory({
      newId: () => 'rpt-1',
      now: () => new Date('2026-11-19T21:01:00.000Z'),
    })

    const result = reports.create(
      {
        reporterUserId: 'bob',
        postId: post.id,
        reason: 'spam',
        note: 'looks fake',
      },
      {
        post,
        viewCtx: viewCtx({ viewerUserId: 'bob', areFriends: false }),
      },
    )
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.report.id, 'rpt-1')
    assert.equal(result.report.postId, post.id)
    assert.equal(result.report.commentId, null)
    assert.equal(result.report.reporterUserId, 'bob')
    assert.equal(result.report.reason, 'spam')
    assert.equal(result.report.note, 'looks fake')
    assert.equal(result.report.status, 'open')
    assert.equal(reports.getOpen('bob', post.id)?.id, 'rpt-1')

    // Optional commentId under the same post.
    const comments = createCommentMemory({
      newId: () => 'c-1',
      now: () => new Date('2026-11-19T21:02:00.000Z'),
    })
    const comment = comments.create(
      { authorUserId: 'carol', postId: post.id, body: 'bad comment' },
      {
        post,
        viewCtx: viewCtx({ viewerUserId: 'carol', areFriends: false }),
        interactCtx: {
          isBlocked: false,
          actorHidden: false,
          otherHidden: false,
          actorBannedAt: null,
          otherBannedAt: null,
        },
      },
    )
    assert.equal(comment.ok, true)
    if (!comment.ok) return

    const withComment = reports.create(
      {
        reporterUserId: 'bob',
        postId: post.id,
        commentId: comment.comment.id,
        reason: 'harassment',
      },
      {
        post,
        comment: comment.comment,
        viewCtx: viewCtx({ viewerUserId: 'bob' }),
      },
    )
    assert.equal(withComment.ok, true)
    if (!withComment.ok) return
    // Second flag updates the one open row (uniqueness).
    assert.equal(withComment.report.id, 'rpt-1')
    assert.equal(withComment.report.commentId, comment.comment.id)
    assert.equal(withComment.report.reason, 'harassment')
    assert.equal(reports.getOpen('bob', post.id)?.id, 'rpt-1')
  })

  it('refuses a report with no post (failure path)', () => {
    assert.deepEqual(
      decideCreateReport(
        null,
        { reporterUserId: 'bob', postId: '', reason: 'spam' },
        { canView: true, comment: null },
      ),
      { ok: false, reason: 'no_post' },
    )
    assert.deepEqual(
      decideCreateReport(
        null,
        { reporterUserId: 'bob', postId: null, reason: 'spam' },
        { canView: true, comment: null },
      ),
      { ok: false, reason: 'no_post' },
    )

    const reports = createReportMemory()
    const missingId = reports.create(
      { reporterUserId: 'bob', reason: 'spam' },
      {
        post: null,
        viewCtx: viewCtx(),
      },
    )
    assert.deepEqual(missingId, { ok: false, reason: 'no_post' })

    const unknownPost = reports.create(
      { reporterUserId: 'bob', postId: 'missing-post', reason: 'spam' },
      {
        post: null,
        viewCtx: viewCtx(),
      },
    )
    assert.deepEqual(unknownPost, { ok: false, reason: 'no_post' })
    assert.equal(reports.getOpen('bob', 'missing-post'), null)
  })

  it('refuses a report when the pair is blocked via canViewPost (blocked-user case)', () => {
    const post = publicPost()
    const reports = createReportMemory()
    const result = reports.create(
      { reporterUserId: 'bob', postId: post.id, reason: 'other' },
      {
        post,
        viewCtx: viewCtx({
          viewerUserId: 'bob',
          isBlocked: true,
        }),
      },
    )
    assert.deepEqual(result, { ok: false, reason: 'cannot_view' })
    assert.equal(reports.getOpen('bob', post.id), null)
  })

  it('files an open story report the viewer can see (success path)', () => {
    const filed = decideCreateStoryReport(
      null,
      { reporterUserId: 'bob', storyId: 'story-1', reason: 'spam' },
      { canView: true, authorUserId: 'alice' },
      { newId: () => 'story-rpt-1', now: () => new Date('2026-11-30T12:00:00.000Z') },
    )
    assert.equal(filed.ok, true)
    if (!filed.ok) return
    assert.equal(filed.report.storyId, 'story-1')
    assert.equal(filed.report.postId, null)
    assert.equal(filed.report.reason, 'spam')

    const problem = decideCreateStoryReport(
      null,
      {
        reporterUserId: 'alice',
        storyId: 'story-1',
        reason: 'other',
        note: 'The photo never loads',
      },
      { canView: true, authorUserId: 'alice' },
      { newId: () => 'story-rpt-2' },
    )
    assert.equal(problem.ok, true)
    if (!problem.ok) return
    assert.equal(problem.report.note, 'The photo never loads')
  })

  it('refuses a story report the viewer cannot file (failure path)', () => {
    const missing = decideCreateStoryReport(
      null,
      { reporterUserId: 'bob', storyId: ' ', reason: 'spam' },
      { canView: true, authorUserId: 'alice' },
    )
    assert.deepEqual(missing, { ok: false, reason: 'no_story' })

    const hidden = decideCreateStoryReport(
      null,
      { reporterUserId: 'bob', storyId: 'story-1', reason: 'harassment' },
      { canView: false, authorUserId: 'alice' },
    )
    assert.deepEqual(hidden, { ok: false, reason: 'cannot_view' })

    const own = decideCreateStoryReport(
      null,
      { reporterUserId: 'alice', storyId: 'story-1', reason: 'spam' },
      { canView: true, authorUserId: 'alice' },
    )
    assert.deepEqual(own, { ok: false, reason: 'self' })

    const blank = decideCreateStoryReport(
      null,
      { reporterUserId: 'bob', storyId: 'story-1', reason: 'other', note: '  ' },
      { canView: true, authorUserId: 'alice' },
    )
    assert.deepEqual(blank, { ok: false, reason: 'invalid' })
  })

  it('files one open member report and a second flag updates it (success path)', () => {
    const rows = new Map<string, ReportRecord>()
    const openFor = (reporter: string, target: string) =>
      [...rows.values()].find(
        (row) =>
          row.reporterUserId === reporter &&
          row.targetUserId === target &&
          row.status === 'open',
      ) ?? null

    const first = decideCreateMemberReport(
      openFor('bob', 'alice'),
      { reporterUserId: 'bob', targetUserId: 'alice', reason: 'spam' },
      { targetExists: true },
      { newId: () => 'member-rpt-1', now: new Date('2026-12-14T20:00:00.000Z') },
    )
    assert.equal(first.ok, true)
    if (!first.ok) return
    assert.equal(first.write, 'insert')
    assert.equal(first.report.targetUserId, 'alice')
    assert.equal(first.report.postId, null)
    assert.equal(first.report.storyId, null)
    assert.equal(first.report.status, 'open')
    rows.set(first.report.id, first.report)

    const second = decideCreateMemberReport(
      openFor('bob', 'alice'),
      { reporterUserId: 'bob', targetUserId: 'alice', reason: 'harassment' },
      { targetExists: true },
      { newId: () => 'member-rpt-2', now: new Date('2026-12-14T20:05:00.000Z') },
    )
    assert.equal(second.ok, true)
    if (!second.ok) return
    assert.equal(second.write, 'update')
    assert.equal(second.report.id, 'member-rpt-1')
    assert.equal(second.report.reason, 'harassment')
    rows.set(second.report.id, second.report)

    assert.equal(rows.size, 1)
    assert.equal(openFor('bob', 'alice')?.reason, 'harassment')
  })

  it('refuses a self or empty member report without a row (failure path)', () => {
    const own = decideCreateMemberReport(
      null,
      { reporterUserId: 'alice', targetUserId: 'alice', reason: 'spam' },
      { targetExists: true },
    )
    assert.deepEqual(own, { ok: false, reason: 'self' })

    const empty = decideCreateMemberReport(
      null,
      { reporterUserId: 'bob', targetUserId: '  ', reason: 'spam' },
      { targetExists: true },
    )
    assert.deepEqual(empty, { ok: false, reason: 'no_member' })

    const missing = decideCreateMemberReport(
      null,
      { reporterUserId: 'bob', reason: 'spam' },
      { targetExists: true },
    )
    assert.deepEqual(missing, { ok: false, reason: 'no_member' })

    const unknown = decideCreateMemberReport(
      null,
      { reporterUserId: 'bob', targetUserId: 'ghost', reason: 'spam' },
      { targetExists: false },
    )
    assert.deepEqual(unknown, { ok: false, reason: 'no_member' })
  })
})
