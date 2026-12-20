import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createChatMemory } from './memory'
import { decideDmStart, decideGroupAdd } from './rules'

const allowFacts = {
  blocked: false,
  dmPolicy: 'everyone' as const,
  senderIsFollowed: false,
  socialEnabled: false,
  chatDisabled: false,
}

describe('chat who may message', () => {
  it('lets everyone start, and followers start when the sender is followed', async () => {
    assert.equal(decideDmStart({ ...allowFacts, dmPolicy: 'everyone' }).ok, true)
    assert.equal(
      decideDmStart({
        blocked: false,
        dmPolicy: 'followers',
        senderIsFollowed: true,
        socialEnabled: true,
        chatDisabled: false,
      }).ok,
      true,
    )
    assert.equal(
      decideGroupAdd({
        ...allowFacts,
        memberCount: 2,
        cap: 32,
        lastSeq: 4,
      }).ok,
      true,
    )

    const mem = createChatMemory()
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    assert.equal(opened.created, true)

    const follows = createChatMemory({
      isSocialEnabled: async () => true,
      areBlocked: async () => false,
      findFollow: async (follower, followee) => follower === 'd' && followee === 'c',
    })
    follows.setPrefs({ userId: 'd', dmPolicy: 'followers', chatDisabledAt: null })
    const followed = await follows.openOrCreateDm({ actorUserId: 'c', otherUserId: 'd' })
    assert.equal(followed.ok, true)
  })

  it('returns refused and no other reason for block, nobody, followers without Social, and disabled chat', async () => {
    for (const refused of [
      decideDmStart({ ...allowFacts, blocked: true }),
      decideDmStart({ ...allowFacts, dmPolicy: 'nobody' }),
      decideDmStart({
        blocked: false,
        dmPolicy: 'followers',
        senderIsFollowed: true,
        socialEnabled: false,
        chatDisabled: false,
      }),
      decideDmStart({ ...allowFacts, chatDisabled: true }),
    ]) {
      assert.deepEqual(refused, { ok: false, reason: 'refused' })
      assert.equal(Object.keys(refused).sort().join(','), 'ok,reason')
    }

    const blocked = createChatMemory({
      isSocialEnabled: async () => true,
      areBlocked: async () => true,
      findFollow: async () => true,
    })
    assert.deepEqual(await blocked.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' }), {
      ok: false,
      reason: 'refused',
    })

    const nobody = createChatMemory()
    nobody.setPrefs({ userId: 'b', dmPolicy: 'nobody', chatDisabledAt: null })
    assert.deepEqual(await nobody.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' }), {
      ok: false,
      reason: 'refused',
    })

    const followersOff = createChatMemory({
      isSocialEnabled: async () => false,
      findFollow: async () => true,
    })
    followersOff.setPrefs({ userId: 'b', dmPolicy: 'followers', chatDisabledAt: null })
    assert.deepEqual(
      await followersOff.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' }),
      { ok: false, reason: 'refused' },
    )

    const disabled = createChatMemory()
    disabled.setPrefs({
      userId: 'a',
      dmPolicy: 'everyone',
      chatDisabledAt: new Date('2026-12-20T00:00:00.000Z'),
    })
    assert.deepEqual(await disabled.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' }), {
      ok: false,
      reason: 'refused',
    })
  })

  it('keeps an existing thread readable and refuses a send when a block or nobody applies', async () => {
    let blocked = false
    const mem = createChatMemory({
      isSocialEnabled: async () => true,
      areBlocked: async () => blocked,
      findFollow: async () => false,
    })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    const sent = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'hello',
      clientKey: 'k-1',
    })
    assert.equal(sent.ok, true)

    blocked = true
    const listed = await mem.listMessages({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
    })
    assert.equal(listed.ok, true)
    if (!listed.ok) return
    assert.equal(listed.messages.length, 1)

    const blockedSend = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'still here',
      clientKey: 'k-2',
    })
    assert.deepEqual(blockedSend, { ok: false, reason: 'refused' })
    assert.equal(mem.messageCount(), 1)

    blocked = false
    mem.setPrefs({ userId: 'b', dmPolicy: 'nobody', chatDisabledAt: null })
    const nobodySend = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'closed inbox',
      clientKey: 'k-3',
    })
    assert.deepEqual(nobodySend, { ok: false, reason: 'refused' })
    const stillReadable = await mem.listMessages({
      actorUserId: 'b',
      conversationId: opened.conversation.id,
    })
    assert.equal(stillReadable.ok, true)
  })

  it('returns rate_limited when a second create passes the daily cap', async () => {
    const counts = new Map<string, number>()
    const mem = createChatMemory({
      createDailyCap: async () => 1,
      consume: async (key, options) => {
        const next = (counts.get(key) ?? 0) + 1
        counts.set(key, next)
        return next <= options.limit
      },
    })
    const first = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(first.ok, true)
    const second = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'c' })
    assert.deepEqual(second, { ok: false, reason: 'rate_limited' })
    assert.equal(counts.get('chat-create:a'), 2)
  })
})
