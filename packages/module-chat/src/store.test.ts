import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createChatMemory } from './memory'
import { needsHistoryFetch } from './rules'

describe('chat direct messages', () => {
  it('opens one sorted pair, allocates the next seq, and reuses a client key', async () => {
    const mem = createChatMemory({
      now: () => new Date('2026-12-20T00:00:00.000Z'),
    })

    const opened = await mem.openOrCreateDm({ actorUserId: 'b', otherUserId: 'a' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    assert.equal(opened.conversation.userLow, 'a')
    assert.equal(opened.conversation.userHigh, 'b')
    assert.equal(opened.created, true)

    const again = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(again.ok, true)
    if (!again.ok) return
    assert.equal(again.conversation.id, opened.conversation.id)
    assert.equal(again.created, false)

    mem.setLastSeq(opened.conversation.id, 3)
    const sent = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '  hello  ',
      clientKey: 'k-new',
    })
    assert.equal(sent.ok, true)
    if (!sent.ok) return
    assert.equal(sent.message.seq, 4)
    assert.equal(sent.message.body, 'hello')
    assert.equal(sent.reused, false)
    assert.equal(mem.conversation(opened.conversation.id)?.lastSeq, 4)

    const retry = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'hello again',
      clientKey: 'k-new',
    })
    assert.equal(retry.ok, true)
    if (!retry.ok) return
    assert.equal(retry.message.id, sent.message.id)
    assert.equal(retry.message.seq, 4)
    assert.equal(retry.reused, true)
    assert.equal(mem.conversation(opened.conversation.id)?.lastSeq, 4)
    assert.equal(mem.messageCount(), 1)

    const second = await mem.sendMessage({
      actorUserId: 'b',
      conversationId: opened.conversation.id,
      body: 'reply',
      clientKey: 'k-second',
    })
    assert.equal(second.ok, true)
    if (!second.ok) return
    assert.equal(second.message.seq, 5)
    assert.equal(second.reused, false)
    assert.equal(mem.conversation(opened.conversation.id)?.lastSeq, 5)
    assert.equal(mem.messageCount(), 2)

    const listed = await mem.listMessages({
      actorUserId: 'b',
      conversationId: opened.conversation.id,
    })
    assert.equal(listed.ok, true)
    if (!listed.ok) return
    assert.equal(listed.messages.length, 2)
    assert.deepEqual(
      listed.messages.map((row) => row.seq),
      [4, 5],
    )

    const published = mem.published()
    assert.equal(published.length, 4)
    assert.deepEqual(
      [...new Set(published.map((event) => event.channel))].sort(),
      ['user:a', 'user:b'],
    )
    for (const event of published) {
      assert.equal(event.type, 'chat.message')
      assert.deepEqual(Object.keys(event.payload).sort(), [
        'conversationId',
        'kind',
        'messageId',
        'senderId',
        'seq',
      ])
      assert.equal('body' in event.payload, false)
    }
    assert.equal(needsHistoryFetch(4, 6), true)
    assert.equal(needsHistoryFetch(4, 5), false)
  })

  it('refuses a non-member, a removed member, an empty body, and a self pair without writing', async () => {
    const mem = createChatMemory({
      now: () => new Date('2026-12-20T01:00:00.000Z'),
    })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return

    const strangerList = await mem.listMessages({
      actorUserId: 'c',
      conversationId: opened.conversation.id,
    })
    assert.deepEqual(strangerList, { ok: false, reason: 'not_member' })

    const strangerSend = await mem.sendMessage({
      actorUserId: 'c',
      conversationId: opened.conversation.id,
      body: 'nope',
      clientKey: 'k-stranger',
    })
    assert.deepEqual(strangerSend, { ok: false, reason: 'not_member' })
    assert.equal(mem.messageCount(), 0)
    assert.equal(mem.conversation(opened.conversation.id)?.lastSeq, 0)

    const empty = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: '   ',
      clientKey: 'k-empty',
    })
    assert.deepEqual(empty, { ok: false, reason: 'empty' })
    assert.equal(mem.messageCount(), 0)

    const tooLong = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'x'.repeat(4001),
      clientKey: 'k-long',
    })
    assert.deepEqual(tooLong, { ok: false, reason: 'empty' })
    assert.equal(mem.messageCount(), 0)

    const self = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'a' })
    assert.deepEqual(self, { ok: false, reason: 'refused' })

    const first = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'visible later',
      clientKey: 'k-1',
    })
    assert.equal(first.ok, true)
    mem.setFirstVisibleSeq(opened.conversation.id, 'b', 2)
    const windowed = await mem.listMessages({
      actorUserId: 'b',
      conversationId: opened.conversation.id,
    })
    assert.equal(windowed.ok, true)
    if (!windowed.ok) return
    assert.equal(windowed.messages.length, 0)

    mem.leave(opened.conversation.id, 'b')
    const removed = await mem.listMessages({
      actorUserId: 'b',
      conversationId: opened.conversation.id,
    })
    assert.deepEqual(removed, { ok: false, reason: 'not_member' })
    assert.equal(needsHistoryFetch(4, 6), true)
    assert.equal(needsHistoryFetch(4, 5), false)
  })

  it('keeps the row when publish fails', async () => {
    const mem = createChatMemory({ publishFails: true })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    const sent = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'still stored',
      clientKey: 'k-pub',
    })
    assert.equal(sent.ok, true)
    if (!sent.ok) return
    assert.equal(sent.message.seq, 1)
    assert.equal(mem.messageCount(), 1)
    assert.equal(mem.conversation(opened.conversation.id)?.lastSeq, 1)
  })
})
