import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createCommentWithGates } from './comments'
import {
  canViewPostContextFromFeedFacts,
  matchesCanViewPostPredicate,
} from './feed'
import { createGroupMemory } from './groups'
import { canInteract, type CanInteractContext } from './interact'
import {
  canViewBoundMedia,
  canViewPost,
  decideApproveGroupHold,
  decideApprovePendingPost,
  decideRejectGroupHold,
  decideRestoreGroupModeratorHide,
  decideSetPostAudience,
  narrowerBoundMediaOwner,
  resolvePostPermalink,
  type CanViewPostContext,
  type PostRecord,
} from './posts'

function interactOk(overrides: Partial<CanInteractContext> = {}): CanInteractContext {
  return {
    isBlocked: false,
    actorHidden: false,
    otherHidden: false,
    actorBannedAt: null,
    otherBannedAt: null,
    ...overrides,
  }
}

function viewCtx(overrides: Partial<CanViewPostContext> = {}): CanViewPostContext {
  return {
    viewerUserId: 'bob',
    areFriends: false,
    isBlocked: false,
    authorHidden: false,
    isGroupMember: true,
    isPageLiker: false,
    isPageAdmin: false,
    canManagePosts: false,
    ...overrides,
  }
}

function setupGroup() {
  const mem = createGroupMemory({
    now: () => new Date('2026-12-19T12:00:00.000Z'),
    newId: (() => {
      let n = 0
      return () => `id-${++n}`
    })(),
  })
  const category = mem.createCategory({ name: 'General', kind: 'general' })
  assert.equal(category.ok, true)
  if (!category.ok) throw new Error('expected category')
  const created = mem.createGroup({
    name: 'Night Ops',
    categoryId: category.category.id,
    ownerUserId: 'alice',
    visibility: 'open',
  })
  assert.equal(created.ok, true)
  if (!created.ok) throw new Error('expected group')
  const joined = mem.join(created.group.id, 'bob')
  assert.equal(joined.ok, true)
  return { mem, group: created.group }
}

describe('group wall policy', () => {
  it('shows a not-moderated member post at once, and a moderated post after a moderator approves (success path)', () => {
    const { mem, group } = setupGroup()
    assert.equal(group.moderation, 'not_moderated')

    const openPost = mem.wallPost({
      authorUserId: 'bob',
      groupId: group.id,
      body: 'Visible now',
    })
    assert.equal(openPost.ok, true)
    if (!openPost.ok) return
    assert.equal(openPost.post.groupHold, false)
    assert.equal(
      canViewPost(
        openPost.post,
        viewCtx({ viewerUserId: 'alice', isGroupMember: true }),
      ),
      true,
    )

    const switched = mem.setModeration({
      groupId: group.id,
      actorUserId: 'alice',
      moderation: 'moderated',
    })
    assert.equal(switched.ok, true)

    const held = mem.wallPost({
      authorUserId: 'bob',
      groupId: group.id,
      body: 'Needs approval',
    })
    assert.equal(held.ok, true)
    if (!held.ok) return
    assert.equal(held.post.groupHold, true)
    assert.equal(held.post.pendingReview, false)
    assert.equal(
      canViewPost(held.post, viewCtx({ viewerUserId: 'bob' })),
      true,
    )
    assert.equal(
      canViewPost(
        held.post,
        viewCtx({ viewerUserId: 'alice', isGroupModerator: true }),
      ),
      true,
    )
    assert.equal(
      canViewPost(
        held.post,
        viewCtx({ viewerUserId: 'carol', isGroupMember: true }),
      ),
      false,
    )

    const approved = decideApproveGroupHold(
      held.post,
      { actorUserId: 'alice', postId: held.post.id },
      { isGroupModerator: true, canManagePosts: false },
    )
    assert.equal(approved.ok, true)
    if (!approved.ok) return
    assert.equal(approved.post.groupHold, false)
    assert.equal(
      canViewPost(
        approved.post,
        viewCtx({ viewerUserId: 'carol', isGroupMember: true }),
      ),
      true,
    )
  })

  it('refuses a member post on admins-only, a non-moderator approve, a staff hold after group approve, an audience change, and a comment (failure path)', () => {
    const { mem, group } = setupGroup()

    const adminsOnly = mem.setModeration({
      groupId: group.id,
      actorUserId: 'alice',
      moderation: 'admins_only',
    })
    assert.equal(adminsOnly.ok, true)
    const memberPost = mem.wallPost({
      authorUserId: 'bob',
      groupId: group.id,
      body: 'Member try',
    })
    assert.deepEqual(memberPost, { ok: false, reason: 'admins_only' })

    const ownerPost = mem.wallPost({
      authorUserId: 'alice',
      groupId: group.id,
      body: 'Owner post stays allowed',
    })
    assert.equal(ownerPost.ok, true)

    const moderated = mem.setModeration({
      groupId: group.id,
      actorUserId: 'alice',
      moderation: 'moderated',
    })
    assert.equal(moderated.ok, true)
    const held = mem.wallPost({
      authorUserId: 'bob',
      groupId: group.id,
      body: 'Hold me',
    })
    assert.equal(held.ok, true)
    if (!held.ok) return

    const strangerApprove = decideApproveGroupHold(
      held.post,
      { actorUserId: 'bob', postId: held.post.id },
      { isGroupModerator: false, canManagePosts: false },
    )
    assert.deepEqual(strangerApprove, { ok: false, reason: 'cannot_manage' })

    const dual: PostRecord = { ...held.post, pendingReview: true }
    const groupApproved = decideApproveGroupHold(
      dual,
      { actorUserId: 'alice', postId: dual.id },
      { isGroupModerator: true, canManagePosts: false },
    )
    assert.equal(groupApproved.ok, true)
    if (!groupApproved.ok) return
    assert.equal(groupApproved.post.groupHold, false)
    assert.equal(groupApproved.post.pendingReview, true)

    const staffApproved = decideApprovePendingPost(
      { ...held.post, pendingReview: true },
      { actorUserId: 'staff', postId: held.post.id },
      { canManagePosts: true },
    )
    assert.equal(staffApproved.ok, true)
    if (!staffApproved.ok) return
    assert.equal(staffApproved.post.pendingReview, false)
    assert.equal(staffApproved.post.groupHold, true)

    const audience = decideSetPostAudience(held.post, {
      actorUserId: 'bob',
      postId: held.post.id,
      audience: 'public',
    })
    assert.deepEqual(audience, { ok: false, reason: 'group_hold' })

    const comment = createCommentWithGates(
      { authorUserId: 'bob', postId: held.post.id, body: 'too soon' },
      {
        post: held.post,
        parent: null,
        viewCtx: viewCtx({ viewerUserId: 'bob' }),
        interactCtx: interactOk(),
      },
    )
    assert.deepEqual(comment, { ok: false, reason: 'held' })
  })

  it('keeps held posts held after moderated → not_moderated, and lets members post again after admins_only lifts', () => {
    const { mem, group } = setupGroup()
    mem.setModeration({
      groupId: group.id,
      actorUserId: 'alice',
      moderation: 'moderated',
    })
    const held = mem.wallPost({
      authorUserId: 'bob',
      groupId: group.id,
      body: 'Still held',
    })
    assert.equal(held.ok, true)
    if (!held.ok) return

    const opened = mem.setModeration({
      groupId: group.id,
      actorUserId: 'alice',
      moderation: 'not_moderated',
    })
    assert.equal(opened.ok, true)
    const stored = mem.bag.posts.get(held.post.id)
    assert.equal(stored?.groupHold, true)

    mem.setModeration({
      groupId: group.id,
      actorUserId: 'alice',
      moderation: 'admins_only',
    })
    const existing = mem.wallPost({
      authorUserId: 'alice',
      groupId: group.id,
      body: 'Owner while admins only',
    })
    assert.equal(existing.ok, true)
    const refused = mem.wallPost({
      authorUserId: 'bob',
      groupId: group.id,
      body: 'Member blocked',
    })
    assert.deepEqual(refused, { ok: false, reason: 'admins_only' })

    mem.setModeration({
      groupId: group.id,
      actorUserId: 'alice',
      moderation: 'not_moderated',
    })
    const again = mem.wallPost({
      authorUserId: 'bob',
      groupId: group.id,
      body: 'Member again',
    })
    assert.equal(again.ok, true)
    if (!again.ok) return
    assert.equal(again.post.groupHold, false)
  })

  it('hides a rejected post with a group-moderator hide that a moderator can restore', () => {
    const { mem, group } = setupGroup()
    mem.setModeration({
      groupId: group.id,
      actorUserId: 'alice',
      moderation: 'moderated',
    })
    const held = mem.wallPost({
      authorUserId: 'bob',
      groupId: group.id,
      body: 'Reject me',
    })
    assert.equal(held.ok, true)
    if (!held.ok) return

    const rejected = decideRejectGroupHold(
      held.post,
      { actorUserId: 'alice', postId: held.post.id },
      { isGroupModerator: true, canManagePosts: false },
    )
    assert.equal(rejected.ok, true)
    if (!rejected.ok) return
    assert.equal(rejected.post.groupHold, false)
    assert.equal(rejected.post.groupModeratorHidden, true)
    assert.equal(rejected.post.staffHidden, false)
    assert.equal(
      canViewPost(
        rejected.post,
        viewCtx({ viewerUserId: 'carol', isGroupMember: true }),
      ),
      false,
    )
    assert.equal(
      canViewPost(
        rejected.post,
        viewCtx({ viewerUserId: 'alice', isGroupModerator: true }),
      ),
      true,
    )

    const restored = decideRestoreGroupModeratorHide(
      rejected.post,
      { actorUserId: 'alice', postId: rejected.post.id },
      { isGroupModerator: true, canManagePosts: false },
    )
    assert.equal(restored.ok, true)
    if (!restored.ok) return
    assert.equal(restored.post.groupModeratorHidden, false)
  })
})

describe('group hold canViewPost / feed / media', () => {
  it('lets the author, a group moderator, and Social staff read a group-held post (success path)', () => {
    const { mem, group } = setupGroup()
    mem.setModeration({
      groupId: group.id,
      actorUserId: 'alice',
      moderation: 'moderated',
    })
    const held = mem.wallPost({
      authorUserId: 'bob',
      groupId: group.id,
      body: 'Held',
    })
    assert.equal(held.ok, true)
    if (!held.ok) return

    assert.equal(canViewPost(held.post, viewCtx({ viewerUserId: 'bob' })), true)
    assert.equal(
      canViewPost(
        held.post,
        viewCtx({ viewerUserId: 'alice', isGroupModerator: true }),
      ),
      true,
    )
    assert.equal(
      canViewPost(
        held.post,
        viewCtx({
          viewerUserId: 'staff',
          isGroupMember: false,
          canManagePosts: true,
        }),
      ),
      true,
    )
    assert.equal(
      resolvePostPermalink(
        held.post,
        viewCtx({ viewerUserId: 'alice', isGroupModerator: true }),
      ).ok,
      true,
    )
  })

  it('denies another member the group-held post, permalink, feed predicate, and media serve (failure path)', () => {
    const { mem, group } = setupGroup()
    mem.setModeration({
      groupId: group.id,
      actorUserId: 'alice',
      moderation: 'moderated',
    })
    const held = mem.wallPost({
      authorUserId: 'bob',
      groupId: group.id,
      body: 'Held',
    })
    assert.equal(held.ok, true)
    if (!held.ok) return

    const memberCtx = viewCtx({ viewerUserId: 'carol', isGroupMember: true })
    assert.equal(canViewPost(held.post, memberCtx), false)
    assert.deepEqual(resolvePostPermalink(held.post, memberCtx), {
      ok: false,
      reason: 'not_found',
    })

    const facts = {
      friendIds: new Set<string>(),
      blockedPeerIds: new Set<string>(),
      hiddenAuthorIds: new Set<string>(),
      memberGroupIds: new Set([group.id]),
    }
    assert.equal(
      matchesCanViewPostPredicate(held.post, 'carol', facts),
      canViewPost(
        held.post,
        canViewPostContextFromFeedFacts(held.post, 'carol', facts),
      ),
    )
    assert.equal(matchesCanViewPostPredicate(held.post, 'carol', facts), false)
    assert.equal(
      matchesCanViewPostPredicate(held.post, 'alice', {
        ...facts,
        moderatorGroupIds: new Set([group.id]),
      }),
      true,
    )

    assert.equal(
      canViewBoundMedia(
        {
          authorUserId: held.post.authorUserId,
          audience: 'group',
          groupId: group.id,
          groupHold: true,
        },
        memberCtx,
      ),
      false,
    )
    const narrowed = narrowerBoundMediaOwner(
      {
        authorUserId: 'bob',
        audience: 'group',
        groupId: group.id,
        groupHold: true,
      },
      {
        authorUserId: 'bob',
        audience: 'group',
        groupId: group.id,
        pendingReview: true,
      },
    )
    assert.equal(narrowed.groupHold, true)
    assert.equal(narrowed.pendingReview, true)
  })
})
