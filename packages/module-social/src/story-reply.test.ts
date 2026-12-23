/**
 * Story reply store: Chat door send, Chat off, blocked pair.
 */

import assert from 'node:assert/strict'
import { beforeEach, describe, it, mock } from 'node:test'

import type { StoryRecord } from './stories'

const NOW = new Date('2026-12-23T12:00:00.000Z')

const story: StoryRecord = {
  id: 'story-1',
  authorUserId: 'alice',
  mediaId: 'media-1',
  mimeType: 'image/jpeg',
  background: null,
  layers: [],
  effect: null,
  mediaScale: 1,
  mediaX: 0.5,
  mediaY: 0.5,
  aiLabeled: false,
  stickers: [],
  musicProvider: null,
  musicTrackId: null,
  musicTitle: null,
  musicArtist: null,
  expiresAt: new Date('2026-12-24T12:00:00.000Z'),
  expiredAt: null,
  extensions: {},
  createdAt: NOW,
  updatedAt: NOW,
}

let chatEnabled = true
let canSee = true
let interactOk = true
let doorMode: 'on' | 'off' | 'missing' = 'on'
const opened: Array<{ actorUserId: string; otherUserId: string }> = []
const sent: Array<{ actorUserId: string; conversationId: string; body: string }> = []

function mockNamed(specifier: string, exports: Record<string, unknown>) {
  mock.module(specifier, {
    namedExports: exports,
  } as unknown as Parameters<typeof mock.module>[1])
}

mockNamed('@/core/settings', {
  MODULE_IDS: { chat: 'product:chat', social: 'product:social' },
  getSiteSettings: async () => ({}),
  isCatalogModuleEnabled: () => chatEnabled,
})

mockNamed('./stories-store', {
  findStory: async (storyId: string) => (storyId === story.id ? story : null),
  viewerCanSeeStory: async () => (canSee ? story : null),
})

mockNamed('./reactions-store', {
  canActorInteractWith: async () => interactOk,
})

mockNamed('@/generated/module-registry.server', {
  loadModuleDoor: async () => {
    if (doorMode === 'missing') return null
    if (doorMode === 'off') {
      return {
        openOrCreateDm: async () => ({ ok: false, reason: 'disabled' }),
        sendMessage: async () => ({ ok: false, reason: 'disabled' }),
      }
    }
    return {
      openOrCreateDm: async (input: { actorUserId: string; otherUserId: string }) => {
        opened.push(input)
        return {
          ok: true,
          value: { ok: true, conversation: { id: 'dm-1' }, created: true },
        }
      },
      sendMessage: async (input: {
        actorUserId: string
        conversationId: string
        body: string
      }) => {
        sent.push({
          actorUserId: input.actorUserId,
          conversationId: input.conversationId,
          body: input.body,
        })
        return {
          ok: true,
          value: { ok: true, message: { id: 'msg-1' }, reused: false },
        }
      },
    }
  },
})

const { replyToStory } = await import('./story-reply-store')

describe('story reply store', () => {
  beforeEach(() => {
    chatEnabled = true
    canSee = true
    interactOk = true
    doorMode = 'on'
    opened.length = 0
    sent.length = 0
  })

  it('opens a DM and sends the reply through Chat (success path)', async () => {
    const result = await replyToStory({
      actorUserId: 'bob',
      storyId: 'story-1',
      body: 'Nice shot',
    })
    assert.deepEqual(result, {
      ok: true,
      conversationId: 'dm-1',
      messageId: 'msg-1',
    })
    assert.deepEqual(opened, [{ actorUserId: 'bob', otherUserId: 'alice' }])
    assert.deepEqual(sent, [
      { actorUserId: 'bob', conversationId: 'dm-1', body: 'Nice shot' },
    ])
  })

  it('does not call Chat when the pack is off (failure path)', async () => {
    chatEnabled = false
    const result = await replyToStory({
      actorUserId: 'bob',
      storyId: 'story-1',
      body: 'Nice shot',
    })
    assert.deepEqual(result, { ok: false, reason: 'chat_off' })
    assert.equal(opened.length, 0)
    assert.equal(sent.length, 0)
  })

  it('does not call Chat when the pair is blocked (failure path)', async () => {
    canSee = false
    interactOk = false
    const result = await replyToStory({
      actorUserId: 'bob',
      storyId: 'story-1',
      body: 'Nice shot',
    })
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.reason === 'cannot_view' || result.reason === 'cannot_interact', true)
    assert.equal(opened.length, 0)
    assert.equal(sent.length, 0)
  })
})
