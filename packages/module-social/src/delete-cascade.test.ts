/**
 * Post delete keeps report rows. Story delete closes open story reports.
 * Comment reactions, challenge rows, and conversation anchors leave with the post.
 */

import assert from 'node:assert/strict'
import { beforeEach, describe, it, mock } from 'node:test'

import {
  sfSocialActivities,
  sfSocialChallengeEntries,
  sfSocialChallengeLikes,
  sfSocialChallenges,
  sfSocialComments,
  sfSocialConversations,
  sfSocialMentions,
  sfSocialPollVotes,
  sfSocialPostHides,
  sfSocialPostMedia,
  sfSocialPostTags,
  sfSocialPosts,
  sfSocialReactions,
  sfSocialReports,
  sfSocialSaves,
  sfSocialStories,
  sfSocialStoryMentions,
  sfSocialStoryViews,
} from '@/modules/social/schema'

const NOW = new Date('2026-12-23T14:00:00.000Z')

const postRow = {
  id: 'post-1',
  authorUserId: 'alice',
  body: 'hello',
  kind: 'text',
  audience: 'friends',
  groupId: null,
  pageId: null,
  sharedPostId: null,
  linkUrl: null,
  linkTitle: null,
  linkDescription: null,
  linkImageUrl: null,
  pollOptions: [],
  pollClosedAt: null,
  placeLabel: null,
  mapsPinId: null,
  placeLat: null,
  placeLng: null,
  staffHidden: false,
  pendingReview: false,
  groupHold: false,
  groupModeratorHidden: false,
  isAnnouncement: false,
  isSticky: false,
  editedAt: null,
  extensions: {},
  createdAt: NOW,
  updatedAt: NOW,
}

const storyRow = {
  id: 'story-1',
  authorUserId: 'alice',
  mediaId: 'img-1',
  mimeType: 'image/jpeg',
  background: null,
  layers: [],
  effect: null,
  aiLabeled: false,
  mediaScale: 1,
  mediaX: 0.5,
  mediaY: 0.5,
  stickers: [],
  musicProvider: null,
  musicTrackId: null,
  musicTitle: null,
  musicArtist: null,
  expiresAt: new Date('2026-12-24T14:00:00.000Z'),
  expiredAt: null,
  extensions: {},
  createdAt: NOW,
  updatedAt: NOW,
}

let deletedTables: unknown[] = []
let reportUpdates: Array<{ status?: string }> = []
let txCalls = 0
let reportRowsKept = true

function tableName(table: unknown): string {
  if (table === sfSocialPosts) return 'posts'
  if (table === sfSocialComments) return 'comments'
  if (table === sfSocialReactions) return 'reactions'
  if (table === sfSocialPostMedia) return 'post_media'
  if (table === sfSocialActivities) return 'activities'
  if (table === sfSocialPostTags) return 'tags'
  if (table === sfSocialMentions) return 'mentions'
  if (table === sfSocialSaves) return 'saves'
  if (table === sfSocialPollVotes) return 'poll_votes'
  if (table === sfSocialPostHides) return 'hides'
  if (table === sfSocialChallenges) return 'challenges'
  if (table === sfSocialChallengeLikes) return 'challenge_likes'
  if (table === sfSocialChallengeEntries) return 'challenge_entries'
  if (table === sfSocialConversations) return 'conversations'
  if (table === sfSocialReports) return 'reports'
  if (table === sfSocialStories) return 'stories'
  if (table === sfSocialStoryViews) return 'story_views'
  if (table === sfSocialStoryMentions) return 'story_mentions'
  return 'other'
}

function rowsFor(table: unknown): unknown[] {
  if (table === sfSocialPosts) return [postRow]
  if (table === sfSocialPostMedia) return []
  if (table === sfSocialComments) return [{ id: 'c1' }]
  if (table === sfSocialChallenges) return [{ id: 'ch1' }]
  if (table === sfSocialStories) return [storyRow]
  return []
}

function selectChain() {
  let table: unknown = null
  const chain: {
    from: (next: unknown) => typeof chain
    where: () => typeof chain
    limit: () => Promise<unknown[]>
    orderBy: () => Promise<unknown[]>
    then: Promise<unknown[]>['then']
  } = {
    from(next) {
      table = next
      return chain
    },
    where() {
      return chain
    },
    limit: async () => rowsFor(table),
    orderBy: async () => rowsFor(table),
    then(resolve, reject) {
      return Promise.resolve(rowsFor(table)).then(resolve, reject)
    },
  }
  return chain
}

function writeApi(target: { deleted: unknown[]; updates: Array<{ status?: string }> }) {
  return {
    select: () => selectChain(),
    delete: (table: unknown) => ({
      where: async () => {
        target.deleted.push(table)
        if (table === sfSocialReports) reportRowsKept = false
      },
    }),
    update: (table: unknown) => ({
      set: (vals: { status?: string }) => ({
        where: async () => {
          if (table === sfSocialReports) target.updates.push(vals)
        },
      }),
    }),
  }
}

function mockNamed(specifier: string, exports: Record<string, unknown>) {
  mock.module(specifier, {
    namedExports: exports,
  } as unknown as Parameters<typeof mock.module>[1])
}

mockNamed('@/core/db', {
  db: {
    select: () => selectChain(),
    transaction: async (fn: (tx: unknown) => Promise<void>) => {
      txCalls += 1
      const txDeleted: unknown[] = []
      const txUpdates: Array<{ status?: string }> = []
      const tx = writeApi({ deleted: txDeleted, updates: txUpdates })
      await fn(tx)
      deletedTables.push(...txDeleted)
      reportUpdates.push(...txUpdates)
    },
  },
})

mockNamed('@/modules/media/api.server', {
  findMediaById: async () => null,
  memberOwnsMedia: async () => false,
})

mockNamed('./friends-store', {
  areBlocked: async () => false,
  areFriends: async () => false,
})

mockNamed('./members-store', {
  getMemberBannedAt: async () => null,
  isMemberAccountHidden: async () => false,
})

mockNamed('./staff-grant', {
  viewerMayModerateSocialContent: async () => false,
})

mockNamed('@/core/music', {
  getReadyMusicProvider: () => null,
})

mockNamed('@/modules/profiles/api.server', {
  getPersonas: async () => new Map(),
})

mockNamed('./settings', {
  loadSocialModuleSettings: async () => ({
    settings: {},
    source: 'default',
    isFallback: true,
  }),
})

const { deletePost } = await import('./posts-store')
const { deleteStory } = await import('./stories-store')

describe('social delete cascades', () => {
  beforeEach(() => {
    deletedTables = []
    reportUpdates = []
    txCalls = 0
    reportRowsKept = true
  })

  it('deletes post dependents and keeps report rows (success path)', async () => {
    const result = await deletePost({ actorUserId: 'alice', postId: 'post-1' })
    assert.equal(result.ok, true)
    assert.equal(txCalls, 1)
    const names = deletedTables.map(tableName)
    assert.equal(names.includes('comments'), true)
    assert.equal(names.includes('reactions'), true)
    assert.equal(names.includes('challenges'), true)
    assert.equal(names.includes('challenge_likes'), true)
    assert.equal(names.includes('challenge_entries'), true)
    assert.equal(names.includes('conversations'), true)
    assert.equal(names.includes('posts'), true)
    assert.equal(names.includes('reports'), false)
    assert.equal(reportRowsKept, true)
  })

  it('refuses a stranger post delete and writes nothing (failure path)', async () => {
    const result = await deletePost({ actorUserId: 'bob', postId: 'post-1' })
    assert.deepEqual(result, { ok: false, reason: 'not_author' })
    assert.equal(txCalls, 0)
    assert.deepEqual(deletedTables, [])
  })

  it('closes open story reports when the story is deleted (success path)', async () => {
    const result = await deleteStory({ actorUserId: 'alice', storyId: 'story-1' })
    assert.equal(result.ok, true)
    const names = deletedTables.map(tableName)
    assert.equal(names.includes('story_views'), true)
    assert.equal(names.includes('story_mentions'), true)
    assert.equal(names.includes('stories'), true)
    assert.equal(reportUpdates.some((row) => row.status === 'dismissed'), true)
    assert.equal(names.includes('reports'), false)
  })

  it('refuses a stranger story delete and leaves reports open (failure path)', async () => {
    const result = await deleteStory({ actorUserId: 'bob', storyId: 'story-1' })
    assert.deepEqual(result, { ok: false, reason: 'not_author' })
    assert.equal(txCalls, 0)
    assert.deepEqual(reportUpdates, [])
  })
})
