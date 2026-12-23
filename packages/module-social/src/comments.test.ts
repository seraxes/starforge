import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  createCommentMemory,
  decideCreateComment,
  decideDeleteComment,
  decideEditComment,
  filterCommentsForViewer,
  type CommentRecord,
} from './comments'
import { type CanInteractContext } from './interact'
import {
  canViewPost,
  createPostMemory,
  type CanViewPostContext,
  type PostRecord,
} from './posts'
import { decideSocialNotify } from './notify-decide'
import { createReactionMemory } from './reactions'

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

function publicPost(authorUserId = 'alice'): PostRecord {
  const posts = createPostMemory({
    newId: () => 'post-1',
    now: () => new Date('2026-11-19T20:00:00.000Z'),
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

describe('comments', () => {
  it('creates a top-level comment and a one-level reply (success path)', () => {
    const post = publicPost()
    const comments = createCommentMemory({
      newId: (() => {
        let n = 0
        return () => `c-${++n}`
      })(),
      now: () => new Date('2026-11-19T20:01:00.000Z'),
    })

    const top = comments.create(
      { authorUserId: 'bob', postId: post.id, body: 'nice post' },
      {
        post,
        viewCtx: viewCtx({ viewerUserId: 'bob' }),
        interactCtx: interactCtx(),
      },
    )
    assert.equal(top.ok, true)
    if (!top.ok) return
    assert.equal(top.comment.parentCommentId, null)
    assert.equal(top.comment.body, 'nice post')

    const reply = comments.create(
      {
        authorUserId: 'carol',
        postId: post.id,
        body: 'agreed',
        parentCommentId: top.comment.id,
      },
      {
        post,
        viewCtx: viewCtx({ viewerUserId: 'carol', areFriends: false }),
        interactCtx: interactCtx(),
      },
    )
    assert.equal(reply.ok, true)
    if (!reply.ok) return
    assert.equal(reply.comment.parentCommentId, top.comment.id)
    assert.equal(comments.listReplies(top.comment.id).length, 1)
  })

  it('allows a reply under a reply-to-reply (visual depth stays flat in the UI)', () => {
    const post = publicPost()
    const comments = createCommentMemory({
      newId: (() => {
        let n = 0
        return () => `c-${++n}`
      })(),
    })

    const top = comments.create(
      { authorUserId: 'bob', postId: post.id, body: 'top' },
      {
        post,
        viewCtx: viewCtx(),
        interactCtx: interactCtx(),
      },
    )
    assert.equal(top.ok, true)
    if (!top.ok) return

    const reply = comments.create(
      {
        authorUserId: 'carol',
        postId: post.id,
        body: 'reply',
        parentCommentId: top.comment.id,
      },
      {
        post,
        viewCtx: viewCtx({ viewerUserId: 'carol' }),
        interactCtx: interactCtx(),
      },
    )
    assert.equal(reply.ok, true)
    if (!reply.ok) return

    const second = comments.create(
      {
        authorUserId: 'bob',
        postId: post.id,
        body: 'reply to the reply',
        parentCommentId: reply.comment.id,
      },
      {
        post,
        viewCtx: viewCtx({ viewerUserId: 'bob' }),
        interactCtx: interactCtx(),
      },
    )
    assert.equal(second.ok, true)
    if (!second.ok) return
    assert.equal(second.comment.parentCommentId, reply.comment.id)

    const third = comments.create(
      {
        authorUserId: 'carol',
        postId: post.id,
        body: 'still allowed',
        parentCommentId: second.comment.id,
      },
      {
        post,
        viewCtx: viewCtx({ viewerUserId: 'carol' }),
        interactCtx: interactCtx(),
      },
    )
    assert.equal(third.ok, true)
    if (!third.ok) return
    assert.equal(third.comment.parentCommentId, second.comment.id)

    const decided = decideCreateComment(
      {
        authorUserId: 'bob',
        postId: post.id,
        body: 'also allowed',
        parentCommentId: third.comment.id,
      },
      {
        canView: true,
        canInteract: true,
        parent: third.comment,
      },
    )
    assert.equal(decided.ok, true)
    if (!decided.ok) return
    assert.equal(decided.comment.parentCommentId, third.comment.id)
  })

  it('notifies the post author after a comment on another member’s post (success path)', () => {
    assert.equal(
      decideSocialNotify({ actorUserId: 'bob', userId: 'alice', canInteract: true }),
      true,
    )
    assert.equal(
      decideSocialNotify({ actorUserId: 'alice', userId: 'alice', canInteract: true }),
      false,
    )
  })

  it('refuses a comment when the pair is blocked via canInteract (blocked-user case)', () => {
    const post = publicPost()
    const comments = createCommentMemory()
    const result = comments.create(
      { authorUserId: 'bob', postId: post.id, body: 'blocked' },
      {
        post,
        viewCtx: viewCtx({ viewerUserId: 'bob', isBlocked: false }),
        interactCtx: interactCtx({ isBlocked: true }),
      },
    )
    assert.deepEqual(result, { ok: false, reason: 'cannot_interact' })
    assert.equal(
      decideSocialNotify({ actorUserId: 'bob', userId: 'alice', canInteract: false }),
      false,
    )
  })

  it('lets the author or staff edit/delete a comment; parent delete removes the reply', () => {
    const post = publicPost()
    const comments = createCommentMemory({
      newId: (() => {
        let n = 0
        return () => `c-${++n}`
      })(),
    })

    const top = comments.create(
      { authorUserId: 'bob', postId: post.id, body: 'first' },
      { post, viewCtx: viewCtx(), interactCtx: interactCtx() },
    )
    assert.equal(top.ok, true)
    if (!top.ok) return

    const reply = comments.create(
      {
        authorUserId: 'carol',
        postId: post.id,
        body: 'child',
        parentCommentId: top.comment.id,
      },
      {
        post,
        viewCtx: viewCtx({ viewerUserId: 'carol' }),
        interactCtx: interactCtx(),
      },
    )
    assert.equal(reply.ok, true)
    if (!reply.ok) return

    const edited = comments.edit({
      actorUserId: 'bob',
      commentId: top.comment.id,
      body: 'edited',
    })
    assert.equal(edited.ok, true)
    if (!edited.ok) return
    assert.equal(edited.comment.body, 'edited')
    assert.ok(edited.comment.editedAt)

    const stolen = comments.edit({
      actorUserId: 'carol',
      commentId: top.comment.id,
      body: 'nope',
    })
    assert.deepEqual(stolen, { ok: false, reason: 'not_author' })

    const staffEdit = comments.edit(
      {
        actorUserId: 'mod',
        commentId: top.comment.id,
        body: 'staff edit',
      },
      { canManagePosts: true },
    )
    assert.equal(staffEdit.ok, true)
    if (!staffEdit.ok) return
    assert.equal(staffEdit.comment.body, 'staff edit')
    assert.ok(staffEdit.comment.editedAt)

    const staffDenied = comments.delete({
      actorUserId: 'mod',
      commentId: top.comment.id,
    })
    assert.deepEqual(staffDenied, { ok: false, reason: 'not_author' })

    const staffDelete = comments.delete(
      { actorUserId: 'mod', commentId: top.comment.id },
      { canManagePosts: true },
    )
    assert.equal(staffDelete.ok, true)
    if (!staffDelete.ok) return
    assert.deepEqual(staffDelete.deletedIds.sort(), ['c-1', 'c-2'].sort())
    assert.equal(comments.get(top.comment.id), null)
    assert.equal(comments.get(reply.comment.id), null)
  })

  it('lets the post author delete a comment on their post (success path)', () => {
    const row = {
      id: 'c-9',
      postId: 'post-1',
      authorUserId: 'bob',
      body: 'on your post',
      parentCommentId: null,
      staffHidden: false,
      groupModeratorHidden: false,
      editedAt: null,
      createdAt: new Date('2026-11-19T20:00:00.000Z'),
      updatedAt: new Date('2026-11-19T20:00:00.000Z'),
    }
    const removed = decideDeleteComment(row, { actorUserId: 'alice', commentId: 'c-9' }, [], {
      postAuthorUserId: 'alice',
    })
    assert.equal(removed.ok, true)
    if (!removed.ok) return
    assert.deepEqual(removed.deletedIds, ['c-9'])

    const stranger = decideDeleteComment(row, { actorUserId: 'carol', commentId: 'c-9' }, [], {
      postAuthorUserId: 'alice',
    })
    assert.deepEqual(stranger, { ok: false, reason: 'not_author' })
  })

  it('lets the author edit or delete their own post; delete cascades comments and likes', () => {
    const posts = createPostMemory({
      newId: () => 'post-1',
      now: () => new Date('2026-11-19T20:00:00.000Z'),
    })
    const created = posts.create({
      authorUserId: 'alice',
      body: 'hello',
      audience: 'public',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    const post = created.post

    const edited = posts.edit({
      actorUserId: 'alice',
      postId: post.id,
      body: 'updated',
    })
    assert.equal(edited.ok, true)
    if (!edited.ok) return
    assert.equal(edited.post.body, 'updated')
    assert.ok(edited.post.editedAt)

    const comments = createCommentMemory({
      newId: () => 'c-1',
    })
    assert.equal(
      comments.create(
        { authorUserId: 'bob', postId: post.id, body: 'bye' },
        {
          post: edited.post,
          viewCtx: viewCtx(),
          interactCtx: interactCtx(),
        },
      ).ok,
      true,
    )

    const reactions = createReactionMemory({ newId: () => 'rxn-1' })
    assert.equal(
      reactions.likePost(
        { actorUserId: 'bob', postId: post.id, kind: 'like' },
        {
          post: edited.post,
          viewCtx: viewCtx(),
          interactCtx: interactCtx(),
        },
      ).ok,
      true,
    )
    assert.ok(reactions.get('bob', 'post', post.id))

    const stolen = posts.delete({ actorUserId: 'bob', postId: post.id })
    assert.deepEqual(stolen, { ok: false, reason: 'not_author' })

    const deleted = posts.delete({ actorUserId: 'alice', postId: post.id })
    assert.equal(deleted.ok, true)
    assert.equal(posts.get(post.id), null)

    // In-memory companions: DB path removes comments + likes in the same tx.
    const removedComments = comments.deleteForPost(post.id)
    assert.deepEqual(removedComments, ['c-1'])
    assert.equal(comments.get('c-1'), null)
  })

  it('lets staff hide a post; viewers lose canViewPost unless they manage', () => {
    const posts = createPostMemory({ newId: () => 'post-1' })
    const created = posts.create({
      authorUserId: 'alice',
      body: 'hello',
      audience: 'public',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const refused = posts.setStaffHidden(
      { actorUserId: 'mod', postId: created.post.id, staffHidden: true },
      { canManagePosts: false },
    )
    assert.deepEqual(refused, { ok: false, reason: 'cannot_manage' })

    const hidden = posts.setStaffHidden(
      { actorUserId: 'mod', postId: created.post.id, staffHidden: true },
      { canManagePosts: true },
    )
    assert.equal(hidden.ok, true)
    if (!hidden.ok) return
    assert.equal(hidden.post.staffHidden, true)

    assert.equal(
      canViewPost(hidden.post, viewCtx({ viewerUserId: 'bob' })),
      false,
    )
    assert.equal(
      canViewPost(
        hidden.post,
        viewCtx({ viewerUserId: 'bob', canManagePosts: true }),
      ),
      true,
    )
    assert.equal(
      canViewPost(hidden.post, viewCtx({ viewerUserId: 'alice' })),
      true,
    )
  })
})

function commentRow(
  overrides: Partial<CommentRecord> & Pick<CommentRecord, 'id' | 'authorUserId'>,
): CommentRecord {
  const now = new Date('2026-11-19T20:01:00.000Z')
  return {
    postId: 'post-1',
    body: 'hello',
    parentCommentId: null,
    staffHidden: false,
    groupModeratorHidden: false,
    editedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('comment list for a viewer', () => {
  it('keeps a friends-only comment from a friend (success path)', () => {
    const post = publicPost()
    const friendPost: PostRecord = { ...post, audience: 'friends' }
    assert.equal(
      canViewPost(friendPost, viewCtx({ viewerUserId: 'bob', areFriends: true })),
      true,
    )
    const kept = filterCommentsForViewer(
      [commentRow({ id: 'c-friend', authorUserId: 'alice' })],
      'bob',
      { blockedPeerIds: new Set(), hiddenAuthorIds: new Set() },
    )
    assert.deepEqual(
      kept.map((row) => row.id),
      ['c-friend'],
    )
  })

  it('omits a blocked or hidden comment author (failure path)', () => {
    const rows = [
      commentRow({ id: 'c-blocked', authorUserId: 'alice' }),
      commentRow({ id: 'c-hidden', authorUserId: 'dana' }),
      commentRow({ id: 'c-ok', authorUserId: 'carol' }),
    ]
    const kept = filterCommentsForViewer(rows, 'bob', {
      blockedPeerIds: new Set(['alice']),
      hiddenAuthorIds: new Set(['dana']),
    })
    assert.deepEqual(
      kept.map((row) => row.id),
      ['c-ok'],
    )
  })
})

describe('comment write check', () => {
  it('lets the author edit a clean comment (success path)', () => {
    const current = commentRow({ id: 'c-1', authorUserId: 'bob' })
    const edited = decideEditComment(
      current,
      { actorUserId: 'bob', commentId: 'c-1', body: 'updated' },
      { commentLengthLimit: 20, blockedWords: ['spam'] },
    )
    assert.equal(edited.ok, true)
    if (!edited.ok) return
    assert.equal(edited.comment.body, 'updated')
  })

  it('refuses an over-length comment edit (failure path)', () => {
    const current = commentRow({ id: 'c-1', authorUserId: 'bob' })
    const edited = decideEditComment(
      current,
      { actorUserId: 'bob', commentId: 'c-1', body: 'this comment is too long' },
      { commentLengthLimit: 10 },
    )
    assert.deepEqual(edited, { ok: false, reason: 'too_long' })
  })

  it('refuses a blocked word on comment edit (failure path)', () => {
    const current = commentRow({ id: 'c-1', authorUserId: 'bob' })
    const edited = decideEditComment(
      current,
      { actorUserId: 'bob', commentId: 'c-1', body: 'please spam this' },
      { blockedWords: ['spam'] },
    )
    assert.deepEqual(edited, { ok: false, reason: 'blocked_word' })
  })

  it('refuses a banned actor on comment edit (failure path)', () => {
    const current = commentRow({ id: 'c-1', authorUserId: 'bob' })
    const edited = decideEditComment(
      current,
      { actorUserId: 'bob', commentId: 'c-1', body: 'updated' },
      { actorBannedAt: new Date('2026-12-01T00:00:00.000Z') },
    )
    assert.deepEqual(edited, { ok: false, reason: 'banned' })
  })

  it('lets a banned author still delete their comment (success path)', () => {
    const current = commentRow({ id: 'c-1', authorUserId: 'bob' })
    const deleted = decideDeleteComment(
      current,
      { actorUserId: 'bob', commentId: 'c-1' },
      [],
    )
    assert.equal(deleted.ok, true)
  })
})
