import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { canInteract, type CanInteractContext } from './interact'
import { STORY_FRAME_MS, storyAfterFrame } from './story-frame'
import { arrangeStoryTray, storyFeedReturnPath } from './story-tray'
import {
  STORY_TTL_MS,
  computeStoryExpiresAt,
  createStoryMemory,
  isStoryExpired,
  listStoryViewerIds,
  selectActiveStories,
} from './stories'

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

describe('stories visibility + viewers', () => {
  it('keeps an active story visible (success path)', () => {
    const createdAt = new Date('2026-11-20T12:00:00.000Z')
    const mem = createStoryMemory({
      now: () => createdAt,
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })

    const created = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-story-1',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    assert.deepEqual(created.story.expiresAt, computeStoryExpiresAt(createdAt))
    assert.equal(created.story.expiresAt.getTime() - createdAt.getTime(), STORY_TTL_MS)
    assert.equal(created.story.expiredAt, null)
    assert.equal(isStoryExpired(created.story, createdAt), false)

    const beforeExpiry = new Date(created.story.expiresAt.getTime() - 1)
    assert.equal(
      mem.canView('bob', created.story.id, interactOk(), beforeExpiry),
      true,
    )
    assert.equal(selectActiveStories([created.story], beforeExpiry).length, 1)
    assert.equal(mem.listActive(beforeExpiry).length, 1)
  })

  it('hides an expired story (failure path)', () => {
    const createdAt = new Date('2026-11-20T12:00:00.000Z')
    const mem = createStoryMemory({
      now: () => createdAt,
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })

    const created = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-story-2',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const afterExpiry = new Date(created.story.expiresAt.getTime())
    assert.equal(isStoryExpired(created.story, afterExpiry), true)
    assert.equal(
      mem.canView('bob', created.story.id, interactOk(), afterExpiry),
      false,
    )
    assert.equal(
      mem.canView('alice', created.story.id, interactOk(), afterExpiry),
      false,
    )
    assert.deepEqual(selectActiveStories([created.story], afterExpiry), [])
    assert.deepEqual(mem.listActive(afterExpiry), [])

    const sweep = mem.sweep(afterExpiry)
    assert.deepEqual(sweep.expireIds, [created.story.id])
    const swept = mem.getStory(created.story.id)
    assert.ok(swept)
    assert.deepEqual(swept!.expiredAt, afterExpiry)
    // Media id is unchanged — file stays in product:media.
    assert.equal(swept!.mediaId, 'media-story-2')
  })

  it('omits a blocked viewer from the author viewer list (blocked-user case)', () => {
    const createdAt = new Date('2026-11-20T12:00:00.000Z')
    const mem = createStoryMemory({
      now: () => createdAt,
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })

    const created = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-story-3',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const okView = mem.recordView({
      storyId: created.story.id,
      userId: 'bob',
      interact: interactOk(),
    })
    assert.equal(okView.ok, true)

    const blocked = interactOk({ isBlocked: true })
    assert.equal(canInteract('carol', 'alice', blocked), false)
    // View row may exist from before the block; list still omits via canInteract.
    mem.bag.views.set(`${created.story.id}\0carol`, {
      id: 'view-carol',
      storyId: created.story.id,
      userId: 'carol',
      createdAt,
      updatedAt: createdAt,
    })

    const viewers = listStoryViewerIds(created.story, [...mem.bag.views.values()], (viewer) => {
      if (viewer === 'carol') return blocked
      return interactOk()
    })
    assert.deepEqual(viewers, ['bob'])
    assert.equal(viewers.includes('carol'), false)

    const refused = mem.recordView({
      storyId: created.story.id,
      userId: 'dave',
      interact: blocked,
    })
    assert.equal(refused.ok, false)
    if (!refused.ok) assert.equal(refused.reason, 'blocked')
  })

  it('keeps every own story in the row and returns to the feed after posting (success path)', () => {
    const bubbles = arrangeStoryTray({
      rows: [
        { storyId: 'friend-new', authorUserId: 'bob', mediaId: 'm-bob-new', seen: false },
        { storyId: 'own-new', authorUserId: 'alice', mediaId: 'm-own-new', seen: false },
        { storyId: 'own-old', authorUserId: 'alice', mediaId: 'm-own-old', seen: true },
        { storyId: 'friend-old', authorUserId: 'bob', mediaId: 'm-bob-old', seen: true },
      ],
      viewerUserId: 'alice',
      surfaceHref: '/en/feed/stories',
      yourStoryLabel: 'Your story',
      labelForAuthor: () => 'Bob',
    })
    assert.deepEqual(
      bubbles.map((row) => row.storyId),
      ['own-new', 'own-old', 'friend-new'],
    )
    assert.equal(bubbles[0]?.label, 'Your story')
    assert.equal(bubbles[0]?.deletable, true)
    assert.equal(bubbles[1]?.mediaId, 'm-own-old')
    assert.equal(bubbles[2]?.key, 'bob')
    assert.equal(bubbles[2]?.mediaId, 'm-bob-new')
    assert.equal(bubbles[2]?.seen, false)

    const listed = arrangeStoryTray({
      rows: [
        { storyId: 'own-new', authorUserId: 'alice', mediaId: 'm-own-new', seen: true },
        { storyId: 'friend-new', authorUserId: 'bob', mediaId: 'm-bob-new', seen: false },
        { storyId: 'friend-old', authorUserId: 'bob', mediaId: 'm-bob-old', seen: true },
      ],
      viewerUserId: 'alice',
      surfaceHref: '/en/feed/stories',
      yourStoryLabel: 'Your story',
      labelForAuthor: () => 'Bob',
      groupOthers: false,
    })
    assert.deepEqual(
      listed.map((row) => row.storyId),
      ['own-new', 'friend-new', 'friend-old'],
    )
    assert.equal(STORY_FRAME_MS, 8_000)
    assert.equal(storyAfterFrame(['own-new', 'own-old', 'friend-new'], 'own-new'), 'own-old')
    assert.equal(storyFeedReturnPath('/en/feed/stories'), '/en/feed')
    assert.equal(storyFeedReturnPath('/feed/stories/'), '/feed')

    const createdAt = new Date('2026-11-20T12:00:00.000Z')
    const mem = createStoryMemory({
      now: () => createdAt,
      newId: () => 'own-story',
    })
    const created = mem.create({ authorUserId: 'alice', mediaId: 'media-own' })
    assert.equal(created.ok, true)
    const removed = mem.remove({ actorUserId: 'alice', storyId: 'own-story' })
    assert.equal(removed.ok, true)
    assert.equal(mem.getStory('own-story'), null)
    const staffMem = createStoryMemory({
      now: () => createdAt,
      newId: () => 'staff-story',
    })
    staffMem.create({ authorUserId: 'alice', mediaId: 'media-staff' })
    const staffRemoved = staffMem.remove(
      { actorUserId: 'mod', storyId: 'staff-story' },
      { canManagePosts: true },
    )
    assert.equal(staffRemoved.ok, true)
    assert.equal(staffMem.getStory('staff-story'), null)
  })

  it('does not put someone else’s story on the create row or leave the feed (failure path)', () => {
    const bubbles = arrangeStoryTray({
      rows: [
        { storyId: ' ', authorUserId: 'alice', mediaId: 'm-blank', seen: false },
        { storyId: 'bob-1', authorUserId: 'bob', mediaId: 'm-bob', seen: false },
      ],
      viewerUserId: 'alice',
      surfaceHref: '/en/feed',
      yourStoryLabel: 'Your story',
      labelForAuthor: () => 'Bob',
    })
    assert.equal(bubbles.length, 1)
    assert.equal(bubbles[0]?.storyId, 'bob-1')
    assert.equal(bubbles[0]?.label, 'Bob')
    assert.equal(bubbles[0]?.deletable, false)
    assert.deepEqual(
      arrangeStoryTray({
        rows: [],
        viewerUserId: 'alice',
        surfaceHref: '/en/feed',
        yourStoryLabel: 'Your story',
        labelForAuthor: () => 'Bob',
      }),
      [],
    )
    assert.equal(storyAfterFrame(['own-new', 'own-old'], 'own-old'), null)
    assert.equal(storyAfterFrame(['own-new'], 'missing'), null)
    assert.equal(storyFeedReturnPath('/en/feed'), null)
    assert.equal(storyFeedReturnPath('/en/feed/stories/extra'), null)

    const createdAt = new Date('2026-11-20T12:00:00.000Z')
    const mem = createStoryMemory({
      now: () => createdAt,
      newId: () => 'kept-story',
    })
    mem.create({ authorUserId: 'alice', mediaId: 'media-kept' })
    const refused = mem.remove({ actorUserId: 'bob', storyId: 'kept-story' })
    assert.equal(refused.ok, false)
    if (!refused.ok) assert.equal(refused.reason, 'not_author')
    assert.equal(mem.getStory('kept-story')?.mediaId, 'media-kept')
    const missing = mem.remove({ actorUserId: 'alice', storyId: 'missing' })
    assert.equal(missing.ok, false)
    if (!missing.ok) assert.equal(missing.reason, 'not_found')
  })
})
