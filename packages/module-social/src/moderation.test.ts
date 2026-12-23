import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { canInteract, isSocialBanned, type CanInteractContext } from './interact'
import { createMemberMemory } from './members'
import {
  createCommentMemory,
  canViewComment,
} from './comments'
import {
  createReportMemory,
  decideResolveReport,
  type ReportRecord,
} from './reports'
import {
  createPostMemory,
  createPostRecord,
  type CanViewPostContext,
} from './posts'
import {
  createFriendshipMemory,
  requestFriendshipWithInteract,
} from './friends'

function interactCtx(
  overrides: Partial<CanInteractContext> = {},
): CanInteractContext {
  return {
    isBlocked: false,
    actorHidden: false,
    otherHidden: false,
    actorBannedAt: null,
    otherBannedAt: null,
    ...overrides,
  }
}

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

describe('moderation', () => {
  it('resolves an open report and staff-hides the post (success path)', () => {
    const now = () => new Date('2026-11-20T01:00:00.000Z')
    const posts = createPostMemory({ newId: () => 'post-1', now })
    const created = posts.create({
      authorUserId: 'alice',
      body: 'spammy',
      audience: 'public',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const reports = createReportMemory({ newId: () => 'rpt-1', now })
    const flagged = reports.create(
      { reporterUserId: 'bob', postId: created.post.id, reason: 'spam' },
      {
        post: created.post,
        viewCtx: viewCtx({ viewerUserId: 'bob', areFriends: false }),
      },
    )
    assert.equal(flagged.ok, true)
    if (!flagged.ok) return
    assert.equal(reports.listOpen().length, 1)

    const refused = reports.resolve(
      { actorUserId: 'mod', reportId: flagged.report.id, status: 'hidden' },
      { canManageReports: false },
    )
    assert.deepEqual(refused, { ok: false, reason: 'cannot_manage' })

    const resolved = reports.resolve(
      { actorUserId: 'mod', reportId: flagged.report.id, status: 'hidden' },
      { canManageReports: true },
    )
    assert.equal(resolved.ok, true)
    if (!resolved.ok) return
    assert.equal(resolved.report.status, 'hidden')
    assert.equal(resolved.hidePost, true)
    assert.equal(resolved.hideCommentId, null)
    assert.equal(resolved.removeStoryId, null)
    assert.equal(resolved.banUserId, null)
    assert.equal(reports.listOpen().length, 0)
    assert.equal(reports.getOpen('bob', created.post.id), null)

    const hidden = posts.setStaffHidden(
      {
        actorUserId: 'mod',
        postId: created.post.id,
        staffHidden: true,
      },
      { canManagePosts: true },
    )
    assert.equal(hidden.ok, true)
    if (!hidden.ok) return
    assert.equal(hidden.post.staffHidden, true)

    // Comment hide / restore on the same queue path.
    const comments = createCommentMemory({ newId: () => 'c-1', now })
    const comment = comments.create(
      { authorUserId: 'carol', postId: created.post.id, body: 'also bad' },
      {
        post: hidden.post,
        viewCtx: viewCtx({
          viewerUserId: 'carol',
          areFriends: false,
          canManagePosts: true,
        }),
        interactCtx: interactCtx(),
      },
    )
    assert.equal(comment.ok, true)
    if (!comment.ok) return

    const hideComment = comments.setStaffHidden(
      { actorUserId: 'mod', commentId: comment.comment.id, staffHidden: true },
      { canManagePosts: true },
    )
    assert.equal(hideComment.ok, true)
    if (!hideComment.ok) return
    assert.equal(hideComment.comment.staffHidden, true)
    assert.equal(
      canViewComment(hideComment.comment, {
        viewerUserId: 'bob',
        canManagePosts: false,
      }),
      false,
    )
    assert.equal(
      canViewComment(hideComment.comment, {
        viewerUserId: 'carol',
        canManagePosts: false,
      }),
      true,
    )

    const restored = comments.setStaffHidden(
      { actorUserId: 'mod', commentId: comment.comment.id, staffHidden: false },
      { canManagePosts: true },
    )
    assert.equal(restored.ok, true)
    if (!restored.ok) return
    assert.equal(restored.comment.staffHidden, false)
  })

  it('hides a comment, removes a story, and bans a member on resolve (success path)', () => {
    const now = new Date('2026-12-23T12:00:00.000Z')
    const commentReport: ReportRecord = {
      id: 'rpt-comment',
      postId: 'post-1',
      storyId: null,
      targetUserId: null,
      groupId: null,
      pageId: null,
      commentId: 'c-1',
      reporterUserId: 'bob',
      reason: 'harassment',
      note: null,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    }
    const hideComment = decideResolveReport(
      commentReport,
      { actorUserId: 'mod', reportId: commentReport.id, status: 'hidden' },
      { canManageReports: true },
      { now },
    )
    assert.equal(hideComment.ok, true)
    if (!hideComment.ok) return
    assert.equal(hideComment.report.status, 'hidden')
    assert.equal(hideComment.hidePost, false)
    assert.equal(hideComment.hideCommentId, 'c-1')
    assert.equal(hideComment.removeStoryId, null)
    assert.equal(hideComment.banUserId, null)

    const storyReport: ReportRecord = {
      ...commentReport,
      id: 'rpt-story',
      postId: null,
      storyId: 'story-1',
      commentId: null,
      reason: 'spam',
    }
    const removeStory = decideResolveReport(
      storyReport,
      { actorUserId: 'mod', reportId: storyReport.id, status: 'hidden' },
      { canManageReports: true },
      { now },
    )
    assert.equal(removeStory.ok, true)
    if (!removeStory.ok) return
    assert.equal(removeStory.report.status, 'hidden')
    assert.equal(removeStory.hidePost, false)
    assert.equal(removeStory.removeStoryId, 'story-1')
    assert.equal(removeStory.banUserId, null)

    const memberReport: ReportRecord = {
      ...commentReport,
      id: 'rpt-member',
      postId: null,
      storyId: null,
      targetUserId: 'alice',
      commentId: null,
    }
    const banMember = decideResolveReport(
      memberReport,
      { actorUserId: 'mod', reportId: memberReport.id, status: 'hidden' },
      { canManageReports: true },
      { now },
    )
    assert.equal(banMember.ok, true)
    if (!banMember.ok) return
    assert.equal(banMember.report.status, 'hidden')
    assert.equal(banMember.hidePost, false)
    assert.equal(banMember.removeStoryId, null)
    assert.equal(banMember.banUserId, 'alice')

    const groupReport: ReportRecord = {
      ...commentReport,
      id: 'rpt-group',
      postId: null,
      storyId: null,
      targetUserId: null,
      groupId: 'group-1',
      pageId: null,
      commentId: null,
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

    const pageReport: ReportRecord = {
      ...groupReport,
      id: 'rpt-page',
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

  it('refuses resolve without reports manage (failure path)', () => {
    const now = new Date('2026-12-23T12:05:00.000Z')
    const storyReport: ReportRecord = {
      id: 'rpt-story-deny',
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
    assert.deepEqual(
      decideResolveReport(
        storyReport,
        { actorUserId: 'mod', reportId: storyReport.id, status: 'hidden' },
        { canManageReports: false },
      ),
      { ok: false, reason: 'cannot_manage' },
    )

    const memberReport: ReportRecord = {
      ...storyReport,
      id: 'rpt-member-deny',
      storyId: null,
      targetUserId: 'alice',
    }
    assert.deepEqual(
      decideResolveReport(
        memberReport,
        { actorUserId: 'mod', reportId: memberReport.id, status: 'hidden' },
        { canManageReports: false },
      ),
      { ok: false, reason: 'cannot_manage' },
    )
  })

  it('refuses a banned member’s post (failure path)', () => {
    const bannedAt = new Date('2026-11-20T02:00:00.000Z')
    assert.equal(isSocialBanned(bannedAt), true)
    assert.equal(isSocialBanned(null), false)

    const members = createMemberMemory({
      now: () => bannedAt,
    })
    const ban = members.ban(
      { actorUserId: 'mod', userId: 'alice' },
      { canManageReports: true },
    )
    assert.equal(ban.ok, true)
    if (!ban.ok) return
    assert.equal(ban.member.bannedAt?.toISOString(), bannedAt.toISOString())

    assert.equal(
      canInteract('alice', 'alice', interactCtx({ actorBannedAt: ban.member.bannedAt })),
      false,
    )

    const refused = createPostRecord(
      { authorUserId: 'alice', body: 'hello', audience: 'public' },
      { authorBannedAt: ban.member.bannedAt },
    )
    assert.deepEqual(refused, { ok: false, reason: 'banned' })

    const posts = createPostMemory({ newId: () => 'post-banned' })
    assert.deepEqual(
      posts.create(
        { authorUserId: 'alice', body: 'hello', audience: 'public' },
        { authorBannedAt: ban.member.bannedAt },
      ),
      { ok: false, reason: 'banned' },
    )

    // Friend request also fails canInteract when banned.
    const graph = createFriendshipMemory()
    assert.deepEqual(
      requestFriendshipWithInteract(null, 'alice', 'bob', interactCtx({
        actorBannedAt: ban.member.bannedAt,
      })),
      { ok: false, reason: 'banned' },
    )
    assert.equal(graph.get('alice', 'bob'), null)

    // Unban clears the gate.
    const unban = members.unban(
      { actorUserId: 'mod', userId: 'alice' },
      { canManageReports: true },
    )
    assert.equal(unban.ok, true)
    if (!unban.ok) return
    assert.equal(unban.member.bannedAt, null)
    const allowed = createPostRecord(
      { authorUserId: 'alice', body: 'back', audience: 'public' },
      { authorBannedAt: unban.member.bannedAt },
    )
    assert.equal(allowed.ok, true)
  })

  it('refuses canInteract when the pair is blocked (blocked-user case)', () => {
    assert.equal(
      canInteract('bob', 'alice', interactCtx({ isBlocked: true })),
      false,
    )
    assert.deepEqual(
      requestFriendshipWithInteract(
        null,
        'bob',
        'alice',
        interactCtx({ isBlocked: true }),
      ),
      { ok: false, reason: 'blocked' },
    )
  })
})
