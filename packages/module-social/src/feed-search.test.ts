import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { selectFeedSearchHits } from './feed-search'
import type { HomeFeedVisibilityFacts } from './feed'
import type { GroupRecord } from './groups'
import { createPostRecord, type PostRecord } from './posts'

function textPost(
  overrides: Partial<PostRecord> & {
    authorUserId: string
    audience: PostRecord['audience']
    body?: string
  },
): PostRecord {
  const created = createPostRecord({
    authorUserId: overrides.authorUserId,
    body: overrides.body ?? 'hello',
    audience: overrides.audience,
    groupId: overrides.groupId,
    pageId: overrides.pageId,
  })
  assert.equal(created.ok, true)
  if (!created.ok) throw new Error('expected post')
  return {
    ...created.post,
    ...overrides,
    createdAt: overrides.createdAt ?? created.post.createdAt,
  }
}

function facts(
  overrides: Partial<HomeFeedVisibilityFacts> = {},
): HomeFeedVisibilityFacts {
  return {
    friendIds: new Set(['bob']),
    blockedPeerIds: new Set(),
    hiddenAuthorIds: new Set(),
    ...overrides,
  }
}

function groupRecord(
  id: string,
  name: string,
  visibility: GroupRecord['visibility'],
): GroupRecord {
  const now = new Date('2026-12-14T12:00:00.000Z')
  return {
    id,
    name,
    slug: id,
    description: '',
    coverMediaId: null,
    categoryId: 'cat',
    visibility,
    ownerUserId: 'owner',
    formDefinitionId: null,
    status: 'active',
    moderation: 'not_moderated',
    ranksSeededAt: null,
    verifiedAt: null,
    extensions: {},
    createdAt: now,
    updatedAt: now,
  }
}

describe('feed search', () => {
  it('returns a visible public post and an open group whose name matches (success path)', () => {
    const ownOnlyMe = textPost({
      id: 'own-only',
      authorUserId: 'alice',
      audience: 'only_me',
      body: 'My gate note',
    })
    const publicPost = textPost({
      id: 'public-gate',
      authorUserId: 'bob',
      audience: 'public',
      body: 'Meet at the gate',
    })
    const picnic = textPost({
      id: 'public-picnic',
      authorUserId: 'bob',
      audience: 'public',
      body: 'Picnic on Sunday',
    })
    const memberWall = textPost({
      id: 'closed-wall-member',
      authorUserId: 'carol',
      audience: 'group',
      groupId: 'g-closed',
      body: 'Gate roster for members',
    })
    const open = groupRecord('g-open', 'Open Gate', 'open')
    const closed = groupRecord('g-closed', 'North Gate', 'closed')
    const other = groupRecord('g-books', 'Book Club', 'open')

    const result = selectFeedSearchHits({
      query: 'GaTe',
      posts: [ownOnlyMe, publicPost, picnic, memberWall],
      groups: [open, closed, other],
      viewerUserId: 'alice',
      facts: facts({ memberGroupIds: new Set(['g-closed']) }),
    })

    assert.deepEqual(
      result.posts.map((post) => post.id),
      ['own-only', 'public-gate', 'closed-wall-member'],
    )
    assert.deepEqual(
      result.groups.map((group) => group.id),
      ['g-open', 'g-closed'],
    )
  })

  it('omits an only_me body and a closed group wall the viewer cannot see (failure path)', () => {
    const onlyMe = textPost({
      id: 'secret',
      authorUserId: 'carol',
      audience: 'only_me',
      body: 'gate code',
    })
    const closedWall = textPost({
      id: 'closed-wall',
      authorUserId: 'carol',
      audience: 'group',
      groupId: 'g-closed',
      body: 'gate roster',
    })
    const strangerPublic = textPost({
      id: 'stranger-public',
      authorUserId: 'carol',
      audience: 'public',
      body: 'Meet at the gate',
    })
    const closed = groupRecord('g-closed', 'North Gate', 'closed')
    const books = groupRecord('g-books', 'Book Club', 'open')
    const input = {
      posts: [onlyMe, closedWall, strangerPublic],
      groups: [closed, books],
      viewerUserId: 'alice',
      facts: facts({ memberGroupIds: new Set<string>() }),
    }

    const result = selectFeedSearchHits({ ...input, query: 'gate' })
    assert.deepEqual(result.posts.map((post) => post.id), [])
    assert.deepEqual(result.groups.map((group) => group.id), ['g-closed'])

    const blank = selectFeedSearchHits({ ...input, query: '   ' })
    assert.deepEqual(blank.posts.map((post) => post.id), [])
    assert.deepEqual(blank.groups.map((group) => group.id), [])
  })
})
