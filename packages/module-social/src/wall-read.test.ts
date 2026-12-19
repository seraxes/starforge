import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  createPostRecord,
  filterPostsVisibleToViewer,
  type CanViewPostContext,
  type PostRecord,
} from './posts'

function baseCtx(overrides: Partial<CanViewPostContext> = {}): CanViewPostContext {
  return {
    viewerUserId: 'bob',
    areFriends: false,
    isBlocked: false,
    authorHidden: false,
    isGroupMember: true,
    isPageLiker: true,
    isPageAdmin: false,
    canManagePosts: false,
    ...overrides,
  }
}

function wallPost(
  overrides: Partial<PostRecord> & Pick<PostRecord, 'audience'>,
): PostRecord {
  const created = createPostRecord({
    authorUserId: overrides.authorUserId ?? 'alice',
    body: 'hello',
    audience: overrides.audience,
    groupId: overrides.groupId,
    pageId: overrides.pageId,
  })
  assert.equal(created.ok, true)
  if (!created.ok) throw new Error('expected post')
  return { ...created.post, ...overrides }
}

describe('wall read check', () => {
  it('keeps a visible group post and the author’s own held post (success path)', () => {
    const visible = wallPost({
      audience: 'group',
      groupId: 'g1',
      id: 'visible',
    })
    const ownHeld = wallPost({
      audience: 'group',
      groupId: 'g1',
      authorUserId: 'bob',
      pendingReview: true,
      id: 'own-held',
    })
    const kept = filterPostsVisibleToViewer([visible, ownHeld], () =>
      baseCtx({ viewerUserId: 'bob' }),
    )
    assert.deepEqual(
      kept.map((post) => post.id),
      ['visible', 'own-held'],
    )
  })

  it('drops a held, staff-hidden, blocked-author, or hidden-author wall post (failure path)', () => {
    const held = wallPost({
      audience: 'group',
      groupId: 'g1',
      pendingReview: true,
      id: 'held',
    })
    const hidden = wallPost({
      audience: 'group',
      groupId: 'g1',
      staffHidden: true,
      id: 'staff-hidden',
    })
    const blocked = wallPost({
      audience: 'group',
      groupId: 'g1',
      id: 'blocked',
    })
    const authorHidden = wallPost({
      audience: 'group',
      groupId: 'g1',
      id: 'author-hidden',
    })
    const pageHidden = wallPost({
      audience: 'public',
      pageId: 'p1',
      staffHidden: true,
      id: 'page-hidden',
    })

    assert.deepEqual(
      filterPostsVisibleToViewer([held], () => baseCtx()).map((post) => post.id),
      [],
    )
    assert.deepEqual(
      filterPostsVisibleToViewer([hidden], () => baseCtx()).map((post) => post.id),
      [],
    )
    assert.deepEqual(
      filterPostsVisibleToViewer([blocked], () =>
        baseCtx({ isBlocked: true }),
      ).map((post) => post.id),
      [],
    )
    assert.deepEqual(
      filterPostsVisibleToViewer([authorHidden], () =>
        baseCtx({ authorHidden: true }),
      ).map((post) => post.id),
      [],
    )
    assert.deepEqual(
      filterPostsVisibleToViewer([pageHidden], () =>
        baseCtx({ isGroupMember: false, isPageLiker: true }),
      ).map((post) => post.id),
      [],
    )
  })
})
