import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createCommentMemory } from './comments'
import {
  createReportMemory,
  decideCreateGroupReport,
  decideCreateMemberReport,
  decideCreatePageReport,
  decideCreateReport,
  decideCreateStoryReport,
  decideResolveReport,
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

  it('files an open comment report on a visible post (success path)', () => {
    const post = publicPost()
    const comments = createCommentMemory({
      newId: () => 'c-report-1',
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

    const reports = createReportMemory({
      newId: () => 'rpt-comment-1',
      now: () => new Date('2026-11-19T21:03:00.000Z'),
    })
    const result = reports.create(
      {
        reporterUserId: 'bob',
        postId: post.id,
        commentId: comment.comment.id,
        reason: 'harassment',
      },
      {
        post,
        comment: comment.comment,
        viewCtx: viewCtx({ viewerUserId: 'bob', areFriends: false }),
      },
    )
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.report.id, 'rpt-comment-1')
    assert.equal(result.report.postId, post.id)
    assert.equal(result.report.commentId, comment.comment.id)
    assert.equal(result.report.reason, 'harassment')
    assert.equal(reports.getOpen('bob', post.id)?.id, 'rpt-comment-1')
  })

  it('refuses a report of a post the viewer cannot see (failure path)', () => {
    const posts = createPostMemory({
      newId: () => 'post-friends',
      now: () => new Date('2026-11-19T21:00:00.000Z'),
    })
    const created = posts.create({
      authorUserId: 'alice',
      body: 'friends only',
      audience: 'friends',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const reports = createReportMemory()
    const result = reports.create(
      { reporterUserId: 'bob', postId: created.post.id, reason: 'spam' },
      {
        post: created.post,
        viewCtx: viewCtx({
          viewerUserId: 'bob',
          areFriends: false,
        }),
      },
    )
    assert.deepEqual(result, { ok: false, reason: 'cannot_view' })
    assert.equal(reports.getOpen('bob', created.post.id), null)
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
      { newId: () => 'story-rpt-1', now: new Date('2026-11-30T12:00:00.000Z') },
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

  it('resolves Hide on a story report that has a null postId (success path)', () => {
    const now = new Date('2026-12-23T12:10:00.000Z')
    const storyReport: ReportRecord = {
      id: 'story-rpt-hide',
      postId: null,
      storyId: 'story-1',
      targetUserId: null,
      groupId: null,
      pageId: null,
      commentId: null,
      reporterUserId: 'bob',
      reason: 'spam',
      note: null,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    }
    const resolved = decideResolveReport(
      storyReport,
      { actorUserId: 'mod', reportId: storyReport.id, status: 'hidden' },
      { canManageReports: true },
      { now },
    )
    assert.equal(resolved.ok, true)
    if (!resolved.ok) return
    assert.equal(resolved.report.postId, null)
    assert.equal(resolved.removeStoryId, 'story-1')
    assert.equal(resolved.hidePost, false)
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

  it('files one open group report and a second flag updates it (success path)', () => {
    const first = decideCreateGroupReport(
      null,
      { reporterUserId: 'bob', groupId: 'group-1', reason: 'spam' },
      { canView: true, ownerUserId: 'alice' },
      { newId: () => 'group-rpt-1', now: new Date('2026-12-23T21:00:00.000Z') },
    )
    assert.equal(first.ok, true)
    if (!first.ok) return
    assert.equal(first.write, 'insert')
    assert.equal(first.report.groupId, 'group-1')
    assert.equal(first.report.postId, null)
    assert.equal(first.report.pageId, null)
    assert.equal(first.report.status, 'open')

    const second = decideCreateGroupReport(
      first.report,
      { reporterUserId: 'bob', groupId: 'group-1', reason: 'harassment' },
      { canView: true, ownerUserId: 'alice' },
      { newId: () => 'group-rpt-2', now: new Date('2026-12-23T21:05:00.000Z') },
    )
    assert.equal(second.ok, true)
    if (!second.ok) return
    assert.equal(second.write, 'update')
    assert.equal(second.report.id, 'group-rpt-1')
    assert.equal(second.report.reason, 'harassment')
  })

  it('refuses a self, missing, or unviewable group report (failure path)', () => {
    const own = decideCreateGroupReport(
      null,
      { reporterUserId: 'alice', groupId: 'group-1', reason: 'spam' },
      { canView: true, ownerUserId: 'alice' },
    )
    assert.deepEqual(own, { ok: false, reason: 'self' })

    const missing = decideCreateGroupReport(
      null,
      { reporterUserId: 'bob', groupId: '  ', reason: 'spam' },
      { canView: true, ownerUserId: 'alice' },
    )
    assert.deepEqual(missing, { ok: false, reason: 'no_group' })

    const hidden = decideCreateGroupReport(
      null,
      { reporterUserId: 'bob', groupId: 'group-draft', reason: 'spam' },
      { canView: false, ownerUserId: 'alice' },
    )
    assert.deepEqual(hidden, { ok: false, reason: 'cannot_view' })
  })

  it('files one open page report and a second flag updates it (success path)', () => {
    const first = decideCreatePageReport(
      null,
      { reporterUserId: 'bob', pageId: 'page-1', reason: 'spam' },
      { canView: true, ownerUserId: 'alice' },
      { newId: () => 'page-rpt-1', now: new Date('2026-12-23T21:10:00.000Z') },
    )
    assert.equal(first.ok, true)
    if (!first.ok) return
    assert.equal(first.write, 'insert')
    assert.equal(first.report.pageId, 'page-1')
    assert.equal(first.report.postId, null)
    assert.equal(first.report.groupId, null)

    const second = decideCreatePageReport(
      first.report,
      { reporterUserId: 'bob', pageId: 'page-1', reason: 'harassment' },
      { canView: true, ownerUserId: 'alice' },
      { newId: () => 'page-rpt-2' },
    )
    assert.equal(second.ok, true)
    if (!second.ok) return
    assert.equal(second.write, 'update')
    assert.equal(second.report.id, 'page-rpt-1')
    assert.equal(second.report.reason, 'harassment')
  })

  it('refuses a self, missing, or unviewable page report (failure path)', () => {
    const own = decideCreatePageReport(
      null,
      { reporterUserId: 'alice', pageId: 'page-1', reason: 'spam' },
      { canView: true, ownerUserId: 'alice' },
    )
    assert.deepEqual(own, { ok: false, reason: 'self' })

    const missing = decideCreatePageReport(
      null,
      { reporterUserId: 'bob', pageId: '', reason: 'spam' },
      { canView: true, ownerUserId: 'alice' },
    )
    assert.deepEqual(missing, { ok: false, reason: 'no_page' })

    const hidden = decideCreatePageReport(
      null,
      { reporterUserId: 'bob', pageId: 'page-draft', reason: 'spam' },
      { canView: false, ownerUserId: 'alice' },
    )
    assert.deepEqual(hidden, { ok: false, reason: 'cannot_view' })
  })

  it('resolves Remove on a group or page report (success path)', () => {
    const now = new Date('2026-12-23T21:20:00.000Z')
    const groupReport: ReportRecord = {
      id: 'group-rpt-hide',
      postId: null,
      storyId: null,
      targetUserId: null,
      groupId: 'group-1',
      pageId: null,
      commentId: null,
      reporterUserId: 'bob',
      reason: 'spam',
      note: null,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    }
    const removeGroup = decideResolveReport(
      groupReport,
      { actorUserId: 'mod', reportId: groupReport.id, status: 'hidden' },
      { canManageReports: true },
      { now },
    )
    assert.equal(removeGroup.ok, true)
    if (!removeGroup.ok) return
    assert.equal(removeGroup.removeGroupId, 'group-1')
    assert.equal(removeGroup.removePageId, null)
    assert.equal(removeGroup.hidePost, false)

    const pageReport: ReportRecord = {
      ...groupReport,
      id: 'page-rpt-hide',
      groupId: null,
      pageId: 'page-1',
    }
    const removePage = decideResolveReport(
      pageReport,
      { actorUserId: 'mod', reportId: pageReport.id, status: 'hidden' },
      { canManageReports: true },
      { now },
    )
    assert.equal(removePage.ok, true)
    if (!removePage.ok) return
    assert.equal(removePage.removePageId, 'page-1')
    assert.equal(removePage.removeGroupId, null)
  })
})
