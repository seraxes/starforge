import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { canInteract, type CanInteractContext } from './interact'
import { STORY_FRAME_MS, storyAfterFrame, storyFrameRemaining } from './story-frame'
import { arrangeStoryTray, storyFeedReturnPath, storyMenuText, storyShareUrl } from './story-tray'
import {
  STORY_TTL_MS,
  computeStoryExpiresAt,
  createStoryMemory,
  decideStoryMentions,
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

  it('keeps the seconds left when a story is paused (success path)', () => {
    const deadline = 10_000
    const pausedAt = 3_000
    const left = storyFrameRemaining(deadline, pausedAt)
    assert.equal(left, 7_000)
    const resumedAt = 12_000
    assert.equal(resumedAt + left, 19_000)
    assert.equal(
      storyShareUrl('/en/feed', '?tab=1', 'story/1'),
      '/en/feed?tab=1#story-story%2F1',
    )
  })

  it('ends the frame and skips a share link when nothing is left to share (failure path)', () => {
    assert.equal(storyFrameRemaining(8_000, 8_000), 0)
    assert.equal(storyFrameRemaining(8_000, 9_500), 0)
    assert.equal(storyFrameRemaining(Number.NaN, 1), 0)
    assert.equal(storyShareUrl('/en/feed', '', '  '), null)
    assert.equal(storyShareUrl('/en/feed', '?x=1', ''), null)
    assert.equal(storyShareUrl('feed', '', 'story-1'), null)
  })

  it('stores one valid text layer on the story (success path)', () => {
    const createdAt = new Date('2026-11-20T12:00:00.000Z')
    const mem = createStoryMemory({
      now: () => createdAt,
      newId: () => 'story-layer-ok',
    })
    const layer = {
      id: 'layer-1',
      kind: 'text' as const,
      text: 'Hello trail',
      color: 'paper' as const,
      variant: 'plain' as const,
      face: 'sans' as const,
      size: 'md' as const,
      x: 0.5,
      y: 0.35,
    }
    const created = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-layer-1',
      layers: [layer],
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.deepEqual(created.story.layers, [layer])
    assert.deepEqual(mem.getStory('story-layer-ok')?.layers, [layer])
  })

  it('stores grayscale effect on the story (success path)', () => {
    const createdAt = new Date('2026-11-20T12:00:00.000Z')
    const mem = createStoryMemory({
      now: () => createdAt,
      newId: () => 'story-effect-ok',
    })
    const created = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-effect-1',
      effect: 'grayscale',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(created.story.effect, 'grayscale')
    assert.equal(mem.getStory('story-effect-ok')?.effect, 'grayscale')
  })

  it('refuses effect blur with invalid_effect (failure path)', () => {
    const createdAt = new Date('2026-11-20T12:00:00.000Z')
    const mem = createStoryMemory({
      now: () => createdAt,
      newId: () => 'story-effect-bad',
    })
    const created = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-effect-blur',
      effect: 'blur',
    })
    assert.equal(created.ok, false)
    if (!created.ok) assert.equal(created.reason, 'invalid_effect')
  })

  it('stores aiLabeled true on the story (success path)', () => {
    const createdAt = new Date('2026-11-20T12:00:00.000Z')
    const mem = createStoryMemory({
      now: () => createdAt,
      newId: () => 'story-ai-ok',
    })
    const created = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-ai-1',
      aiLabeled: true,
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(created.story.aiLabeled, true)
    assert.equal(mem.getStory('story-ai-ok')?.aiLabeled, true)
  })

  it('stores a non-boolean aiLabeled payload as false (failure path)', () => {
    const createdAt = new Date('2026-11-20T12:00:00.000Z')
    const mem = createStoryMemory({
      now: () => createdAt,
      newId: (() => {
        let n = 0
        return () => `story-ai-bad-${++n}`
      })(),
    })
    const payloads: unknown[] = ['yes', 'TRUE', 1, {}, [], null, undefined, '']
    for (let i = 0; i < payloads.length; i++) {
      const created = mem.create({
        authorUserId: 'alice',
        mediaId: `media-ai-bad-${i}`,
        aiLabeled: payloads[i],
      })
      assert.equal(created.ok, true)
      if (!created.ok) return
      assert.equal(created.story.aiLabeled, false)
    }
  })

  it('refuses six layers, overlong text, sticker kind, unknown color, and x outside 0–1 (failure path)', () => {
    const createdAt = new Date('2026-11-20T12:00:00.000Z')
    const mem = createStoryMemory({
      now: () => createdAt,
      newId: (() => {
        let n = 0
        return () => `story-layer-bad-${++n}`
      })(),
    })
    const base = {
      kind: 'text' as const,
      text: 'ok',
      color: 'paper' as const,
      variant: 'plain' as const,
      face: 'sans' as const,
      size: 'md' as const,
      x: 0.5,
      y: 0.5,
    }
    const six = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-six',
      layers: Array.from({ length: 6 }, (_, i) => ({ ...base, id: `L${i}` })),
    })
    assert.equal(six.ok, false)
    if (!six.ok) assert.equal(six.reason, 'invalid_layer')

    const long = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-long',
      layers: [{ ...base, id: 'long', text: 'x'.repeat(201) }],
    })
    assert.equal(long.ok, false)
    if (!long.ok) assert.equal(long.reason, 'invalid_layer')

    const sticker = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-sticker',
      layers: [{ ...base, id: 'sticker', kind: 'sticker' }],
    })
    assert.equal(sticker.ok, false)
    if (!sticker.ok) assert.equal(sticker.reason, 'invalid_layer')

    const color = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-color',
      layers: [{ ...base, id: 'color', color: 'neon' }],
    })
    assert.equal(color.ok, false)
    if (!color.ok) assert.equal(color.reason, 'invalid_layer')

    const xOut = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-x',
      layers: [{ ...base, id: 'x-out', x: 1.2 }],
    })
    assert.equal(xOut.ok, false)
    if (!xOut.ok) assert.equal(xOut.reason, 'invalid_layer')
  })

  it('stores one interact-allowed tag with its handle snapshot (success path)', () => {
    const now = new Date('2026-11-20T12:00:00.000Z')
    const decided = decideStoryMentions(
      {
        authorUserId: 'alice',
        storyId: 'story-tag-ok',
        allowMentions: true,
        tags: [{ userId: 'bob', x: 0.4, y: 0.6 }],
      },
      {
        now,
        newId: () => 'mention-1',
        resolveHandle: (userId) => (userId === 'bob' ? 'bobhandle' : null),
        interactFor: () => interactOk(),
      },
    )
    assert.equal(decided.ok, true)
    if (!decided.ok) return
    assert.equal(decided.mentions.length, 1)
    assert.equal(decided.mentions[0]?.mentionedUserId, 'bob')
    assert.equal(decided.mentions[0]?.handle, 'bobhandle')
    assert.equal(decided.mentions[0]?.x, 0.4)
    assert.equal(decided.mentions[0]?.y, 0.6)
    assert.deepEqual(decided.notifyMentions, [{ userId: 'bob', handle: 'bobhandle' }])
  })

  it('refuses self tag, blocked tag, 11 tags, and allowMentions off (failure path)', () => {
    const now = new Date('2026-11-20T12:00:00.000Z')
    const selfTag = decideStoryMentions(
      {
        authorUserId: 'alice',
        storyId: 'story-tag-self',
        allowMentions: true,
        tags: [{ userId: 'alice', x: 0.5, y: 0.5 }],
      },
      {
        now,
        resolveHandle: () => 'alice',
        interactFor: () => interactOk(),
      },
    )
    assert.equal(selfTag.ok, false)
    if (!selfTag.ok) assert.equal(selfTag.reason, 'cannot_interact')

    const blocked = decideStoryMentions(
      {
        authorUserId: 'alice',
        storyId: 'story-tag-blocked',
        allowMentions: true,
        tags: [{ userId: 'eve', x: 0.2, y: 0.3 }],
      },
      {
        now,
        resolveHandle: () => 'eve',
        interactFor: () => interactOk({ isBlocked: true }),
      },
    )
    assert.equal(blocked.ok, false)
    if (!blocked.ok) assert.equal(blocked.reason, 'cannot_interact')

    const eleven = decideStoryMentions(
      {
        authorUserId: 'alice',
        storyId: 'story-tag-eleven',
        allowMentions: true,
        tags: Array.from({ length: 11 }, (_, i) => ({
          userId: `u${i}`,
          x: 0.1,
          y: 0.1,
        })),
      },
      {
        now,
        resolveHandle: (userId) => userId,
        interactFor: () => interactOk(),
      },
    )
    assert.equal(eleven.ok, false)
    if (!eleven.ok) assert.equal(eleven.reason, 'invalid')

    const mentionsOff = decideStoryMentions(
      {
        authorUserId: 'alice',
        storyId: 'story-tag-off',
        allowMentions: false,
        tags: [{ userId: 'bob', x: 0.5, y: 0.5 }],
      },
      {
        now,
        resolveHandle: () => 'bob',
        interactFor: () => interactOk(),
      },
    )
    assert.equal(mentionsOff.ok, false)
    if (!mentionsOff.ok) assert.equal(mentionsOff.reason, 'disabled')
  })

  it('hides a muted author and fills the story menu line (success path)', () => {
    const bubbles = arrangeStoryTray({
      rows: [
        { storyId: 'own', authorUserId: 'alice', mediaId: 'm-own', seen: true },
        { storyId: 'bob', authorUserId: 'bob', mediaId: 'm-bob', seen: false },
      ],
      viewerUserId: 'alice',
      surfaceHref: '/en/feed',
      yourStoryLabel: 'Your story',
      labelForAuthor: () => 'Bob',
      mutedAuthorIds: new Set(['bob']),
    })
    assert.deepEqual(
      bubbles.map((row) => row.storyId),
      ['own'],
    )
    assert.equal(bubbles[0]?.authorUserId, 'alice')
    assert.equal(
      storyMenuText('Mute %name%', { name: 'Bob' }),
      'Mute Bob',
    )
    assert.equal(
      storyMenuText('Visible to %name% for %hours% hours.', {
        name: 'Bob',
        hours: '24',
      }),
      'Visible to Bob for 24 hours.',
    )
  })

  it('keeps your own story when the mute set names you (failure path)', () => {
    const bubbles = arrangeStoryTray({
      rows: [
        { storyId: 'own', authorUserId: 'alice', mediaId: 'm-own', seen: true },
        { storyId: 'bob', authorUserId: 'bob', mediaId: 'm-bob', seen: false },
      ],
      viewerUserId: 'alice',
      surfaceHref: '/en/feed',
      yourStoryLabel: 'Your story',
      labelForAuthor: () => 'Bob',
      mutedAuthorIds: new Set(['alice']),
    })
    assert.deepEqual(
      bubbles.map((row) => row.storyId),
      ['own', 'bob'],
    )
    assert.equal(storyMenuText('Mute %name%', {}), 'Mute %name%')
    assert.equal(storyMenuText('', { name: 'Bob' }), '')
  })

  it('stores one public Lottie sticker on the story (success path)', () => {
    const sticker = {
      id: 'stk-1',
      mediaId: 'lottie-heart',
      x: 0.4,
      y: 0.6,
      size: 'md' as const,
    }
    const mem = createStoryMemory({
      newId: () => 'story-sticker-ok',
      resolveSticker: (mediaId) =>
        mediaId === 'lottie-heart' ? { mediaId } : null,
    })
    const created = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-photo',
      stickers: [sticker],
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.deepEqual(created.story.stickers, [sticker])
    assert.deepEqual(mem.getStory('story-sticker-ok')?.stickers, [sticker])
  })

  it('refuses nine stickers, a bad position, and an unknown sticker file (failure path)', () => {
    const mem = createStoryMemory({
      newId: (() => {
        let n = 0
        return () => `story-sticker-bad-${++n}`
      })(),
      resolveSticker: (mediaId) =>
        mediaId === 'lottie-ok' ? { mediaId } : null,
    })
    const one = {
      id: 's',
      mediaId: 'lottie-ok',
      x: 0.5,
      y: 0.5,
      size: 'sm' as const,
    }
    const nine = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-photo',
      stickers: Array.from({ length: 9 }, (_, i) => ({ ...one, id: `s${i}` })),
    })
    assert.equal(nine.ok, false)
    if (!nine.ok) assert.equal(nine.reason, 'invalid_sticker')

    const offFrame = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-photo',
      stickers: [{ ...one, id: 'off', x: 2 }],
    })
    assert.equal(offFrame.ok, false)
    if (!offFrame.ok) assert.equal(offFrame.reason, 'invalid_sticker')

    const missing = mem.create({
      authorUserId: 'alice',
      mediaId: 'media-photo',
      stickers: [{ ...one, id: 'miss', mediaId: 'not-a-sticker' }],
    })
    assert.equal(missing.ok, false)
    if (!missing.ok) assert.equal(missing.reason, 'unknown_sticker')
  })

  it('creates a story from one owned video (success path)', () => {
    const mem = createStoryMemory({
      resolveMedia: (mediaId) =>
        mediaId.trim() === 'vid-story'
          ? { mediaId: 'vid-story', mimeType: 'video/mp4' }
          : null,
    })
    const created = mem.create({
      authorUserId: 'alice',
      mediaId: 'vid-story',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(created.story.mediaId, 'vid-story')
    assert.equal(created.story.mimeType, 'video/mp4')
  })
})
