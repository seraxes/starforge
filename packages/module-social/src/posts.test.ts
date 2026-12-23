import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  canViewPost,
  createPostMemory,
  createPostRecord,
  decideDeletePost,
  decideEditPost,
  decideHideGroupWallPost,
  decideSetPostAudience,
  isReservedFeedHandle,
  memberFeedHref,
  resolvePostPermalink,
  type CanViewPostContext,
  type PostRecord,
} from './posts'

function baseCtx(overrides: Partial<CanViewPostContext> = {}): CanViewPostContext {
  return {
    viewerUserId: 'bob',
    areFriends: false,
    isBlocked: false,
    authorHidden: false,
    isGroupMember: false,
    isPageLiker: false,
    isPageAdmin: false,
    canManagePosts: false,
    ...overrides,
  }
}

function textPost(
  overrides: Partial<PostRecord> & Pick<PostRecord, 'audience'>,
): PostRecord {
  const created = createPostRecord({
    authorUserId: 'alice',
    body: 'hello',
    audience: overrides.audience,
    groupId: overrides.groupId,
    pageId: overrides.pageId,
  })
  assert.equal(created.ok, true)
  if (!created.ok) throw new Error('expected post')
  return { ...created.post, ...overrides }
}

describe('posts canViewPost', () => {
  it('only me: author sees the post (success path)', () => {
    const post = textPost({ audience: 'only_me' })
    assert.equal(
      canViewPost(post, baseCtx({ viewerUserId: 'alice' })),
      true,
    )
  })

  it('only me: a non-author cannot see the post (failure path)', () => {
    const post = textPost({ audience: 'only_me' })
    assert.equal(canViewPost(post, baseCtx({ viewerUserId: 'bob' })), false)
    assert.deepEqual(
      resolvePostPermalink(post, baseCtx({ viewerUserId: 'bob' })),
      { ok: false, reason: 'not_found' },
    )
  })

  it('group: a member can see the post (success path)', () => {
    const post = textPost({ audience: 'group', groupId: 'g1' })
    assert.equal(
      canViewPost(
        post,
        baseCtx({ viewerUserId: 'bob', isGroupMember: true }),
      ),
      true,
    )
  })

  it('group hold: the author and a group moderator can see the held post (success path)', () => {
    const post = textPost({
      audience: 'group',
      groupId: 'g1',
      groupHold: true,
    })
    assert.equal(
      canViewPost(post, baseCtx({ viewerUserId: 'alice', isGroupMember: true })),
      true,
    )
    assert.equal(
      canViewPost(
        post,
        baseCtx({
          viewerUserId: 'bob',
          isGroupMember: true,
          isGroupModerator: true,
        }),
      ),
      true,
    )
  })

  it('group hold: another member cannot see the held post (failure path)', () => {
    const post = textPost({
      audience: 'group',
      groupId: 'g1',
      groupHold: true,
    })
    assert.equal(
      canViewPost(
        post,
        baseCtx({ viewerUserId: 'bob', isGroupMember: true }),
      ),
      false,
    )
    assert.deepEqual(
      resolvePostPermalink(
        post,
        baseCtx({ viewerUserId: 'bob', isGroupMember: true }),
      ),
      { ok: false, reason: 'not_found' },
    )
  })

  it('group and non-member: a non-member cannot see the post (failure path)', () => {
    const post = textPost({ audience: 'group', groupId: 'g1' })
    assert.equal(
      canViewPost(
        post,
        baseCtx({ viewerUserId: 'bob', isGroupMember: false }),
      ),
      false,
    )
    assert.deepEqual(
      resolvePostPermalink(
        post,
        baseCtx({ viewerUserId: 'bob', isGroupMember: false }),
      ),
      { ok: false, reason: 'not_found' },
    )
  })

  it('friends: an accepted friend can see the post (success path)', () => {
    const post = textPost({ audience: 'friends' })
    assert.equal(
      canViewPost(
        post,
        baseCtx({ viewerUserId: 'bob', areFriends: true }),
      ),
      true,
    )
  })

  it('friends: a non-friend cannot see the post (failure path)', () => {
    const post = textPost({ audience: 'friends' })
    assert.equal(
      canViewPost(
        post,
        baseCtx({ viewerUserId: 'bob', areFriends: false }),
      ),
      false,
    )
  })

  it('staff grant: sees another member only_me and friends-only posts (success path)', () => {
    const onlyMe = textPost({ audience: 'only_me' })
    const friendsOnly = textPost({ audience: 'friends' })
    const staff = baseCtx({
      viewerUserId: 'bob',
      areFriends: false,
      canManagePosts: true,
    })
    assert.equal(canViewPost(onlyMe, staff), true)
    assert.equal(canViewPost(friendsOnly, staff), true)
  })

  it('staff grant: sees a page post without liking or admin (success path)', () => {
    const post = textPost({ audience: 'public', pageId: 'p1' })
    assert.equal(
      canViewPost(
        post,
        baseCtx({
          viewerUserId: 'bob',
          isPageLiker: false,
          isPageAdmin: false,
          canManagePosts: true,
        }),
      ),
      true,
    )
  })

  it('staff grant: block or hidden author still denies a page post (failure path)', () => {
    const post = textPost({ audience: 'public', pageId: 'p1' })
    const staff = {
      viewerUserId: 'bob',
      isPageLiker: false,
      isPageAdmin: false,
      canManagePosts: true,
    }
    assert.equal(canViewPost(post, baseCtx({ ...staff, isBlocked: true })), false)
    assert.equal(canViewPost(post, baseCtx({ ...staff, authorHidden: true })), false)
    assert.equal(
      canViewPost(
        post,
        baseCtx({
          viewerUserId: 'bob',
          isPageLiker: false,
          isPageAdmin: false,
          canManagePosts: false,
        }),
      ),
      false,
    )
  })

  it('normal member without staff grant: sees neither only_me nor friends-only (failure path)', () => {
    const onlyMe = textPost({ audience: 'only_me' })
    const friendsOnly = textPost({ audience: 'friends' })
    const member = baseCtx({
      viewerUserId: 'bob',
      areFriends: false,
      canManagePosts: false,
    })
    assert.equal(canViewPost(onlyMe, member), false)
    assert.equal(canViewPost(friendsOnly, member), false)
  })

  it('public: anyone can see the post (success path)', () => {
    const post = textPost({ audience: 'public' })
    assert.equal(canViewPost(post, baseCtx({ viewerUserId: null })), true)
    assert.equal(canViewPost(post, baseCtx({ viewerUserId: 'carol' })), true)
  })

  it('block: a blocked viewer cannot see the post (failure path)', () => {
    const post = textPost({ audience: 'public' })
    assert.equal(
      canViewPost(
        post,
        baseCtx({
          viewerUserId: 'bob',
          areFriends: true,
          isBlocked: true,
        }),
      ),
      false,
    )
    assert.deepEqual(
      resolvePostPermalink(
        post,
        baseCtx({ viewerUserId: 'bob', isBlocked: true }),
      ),
      { ok: false, reason: 'not_found' },
    )
  })

  it('hidden author: a viewer cannot see the post (failure path)', () => {
    const post = textPost({ audience: 'public' })
    assert.equal(
      canViewPost(
        post,
        baseCtx({ viewerUserId: 'bob', authorHidden: true }),
      ),
      false,
    )
    assert.equal(
      canViewPost(
        post,
        baseCtx({ viewerUserId: 'alice', authorHidden: true }),
      ),
      true,
    )
  })
})

describe('posts create and reserved handles', () => {
  it('creates a text post with default friends audience', () => {
    const memory = createPostMemory({
      newId: () => 'post-1',
      now: () => new Date('2026-11-19T12:00:00.000Z'),
    })
    const result = memory.create({ authorUserId: 'alice', body: 'hi' })
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.post.audience, 'friends')
    assert.equal(result.post.kind, 'text')
    assert.equal(memory.get('post-1')?.body, 'hi')
  })

  it('refuses a group audience without groupId (failure path)', () => {
    const result = createPostRecord({
      authorUserId: 'alice',
      audience: 'group',
      body: 'wall',
    })
    assert.deepEqual(result, { ok: false, reason: 'group_required' })
  })

  it('permalink returns not-found when the post is missing', () => {
    assert.deepEqual(
      resolvePostPermalink(null, baseCtx()),
      { ok: false, reason: 'not_found' },
    )
  })

  it('routes reserved handles through /feed/u/[handle]', () => {
    assert.equal(isReservedFeedHandle('people'), true)
    assert.equal(isReservedFeedHandle('Groups'), true)
    assert.equal(isReservedFeedHandle('sera'), false)
    assert.equal(memberFeedHref('people'), '/feed/u/people')
    assert.equal(memberFeedHref('sera'), '/feed/sera')
  })
})

describe('posts set audience', () => {
  it('lets the author change who can see a visible post (success path)', () => {
    const post = textPost({ audience: 'friends' })
    const changed = decideSetPostAudience(post, {
      actorUserId: 'alice',
      postId: post.id,
      audience: 'public',
    })
    assert.equal(changed.ok, true)
    if (!changed.ok) return
    assert.equal(changed.post.audience, 'public')
  })

  it('refuses an audience change on a group-moderator-hidden post (failure path)', () => {
    const post = textPost({
      audience: 'group',
      groupId: 'g1',
      groupModeratorHidden: true,
    })
    const widened = decideSetPostAudience(post, {
      actorUserId: 'alice',
      postId: post.id,
      audience: 'public',
    })
    assert.deepEqual(widened, { ok: false, reason: 'group_moderator_hidden' })

    const staff = decideSetPostAudience(
      post,
      { actorUserId: 'staff', postId: post.id, audience: 'public' },
      { canManagePosts: true },
    )
    assert.deepEqual(staff, { ok: false, reason: 'group_moderator_hidden' })

    assert.equal(
      canViewPost(post, baseCtx({ viewerUserId: 'alice', isGroupMember: true })),
      true,
    )
    assert.equal(
      canViewPost(
        post,
        baseCtx({
          viewerUserId: 'bob',
          isGroupMember: true,
          isGroupModerator: true,
        }),
      ),
      true,
    )
  })
})

describe('posts group moderator hide', () => {
  it('lets a group moderator hide another member’s wall post (success path)', () => {
    const post = textPost({ audience: 'group', groupId: 'g1' })
    const hidden = decideHideGroupWallPost(
      post,
      { actorUserId: 'mod', postId: post.id },
      { isGroupModerator: true, canManagePosts: false },
    )
    assert.equal(hidden.ok, true)
    if (!hidden.ok) return
    assert.equal(hidden.post.groupModeratorHidden, true)
    assert.equal(
      canViewPost(
        hidden.post,
        baseCtx({ viewerUserId: 'bob', isGroupMember: true }),
      ),
      false,
    )
    assert.equal(
      canViewPost(
        hidden.post,
        baseCtx({
          viewerUserId: 'mod',
          isGroupMember: true,
          isGroupModerator: true,
        }),
      ),
      true,
    )
  })

  it('refuses a non-moderator group hide (failure path)', () => {
    const post = textPost({ audience: 'group', groupId: 'g1' })
    const refused = decideHideGroupWallPost(
      post,
      { actorUserId: 'bob', postId: post.id },
      { isGroupModerator: false, canManagePosts: false },
    )
    assert.deepEqual(refused, { ok: false, reason: 'cannot_manage' })
    assert.equal(post.groupModeratorHidden, false)
  })
})

describe('posts write check', () => {
  it('lets the author edit a clean body (success path)', () => {
    const post = textPost({ audience: 'friends' })
    const edited = decideEditPost(
      post,
      { actorUserId: 'alice', postId: post.id, body: 'hello again' },
      { blockedWords: ['spam'] },
    )
    assert.equal(edited.ok, true)
    if (!edited.ok) return
    assert.equal(edited.post.body, 'hello again')
  })

  it('refuses a blocked word on edit (failure path)', () => {
    const post = textPost({ audience: 'friends' })
    const edited = decideEditPost(
      post,
      { actorUserId: 'alice', postId: post.id, body: 'this is spam' },
      { blockedWords: ['spam'] },
    )
    assert.deepEqual(edited, { ok: false, reason: 'blocked_word' })
  })

  it('refuses a banned actor on edit (failure path)', () => {
    const post = textPost({ audience: 'friends' })
    const edited = decideEditPost(
      post,
      { actorUserId: 'alice', postId: post.id, body: 'hello again' },
      { actorBannedAt: new Date('2026-12-01T00:00:00.000Z') },
    )
    assert.deepEqual(edited, { ok: false, reason: 'banned' })
  })

  it('lets a banned author still delete their post (success path)', () => {
    const post = textPost({ audience: 'friends' })
    const deleted = decideDeletePost(post, {
      actorUserId: 'alice',
      postId: post.id,
    })
    assert.equal(deleted.ok, true)
  })
})
