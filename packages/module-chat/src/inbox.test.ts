import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createChatMemory } from './memory'
import { dmSeen, showsPerMessageSeen } from './rules'

describe('chat inbox', () => {
  it('counts unread without tombstones, marks read, and shows Seen from the other cursor', async () => {
    let tick = 0
    const mem = createChatMemory({
      now: () => new Date(Date.UTC(2026, 11, 20, 0, 0, tick++)),
    })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return

    for (let seq = 1; seq <= 5; seq += 1) {
      const sent = await mem.sendMessage({
        actorUserId: seq === 5 ? 'a' : 'b',
        conversationId: opened.conversation.id,
        body: `m${seq}`,
        clientKey: `k-${seq}`,
      })
      assert.equal(sent.ok, true)
    }
    assert.equal(mem.conversation(opened.conversation.id)?.lastSeq, 5)
    mem.tombstone(opened.conversation.id, 3)
    mem.setLastReadSeq(opened.conversation.id, 'a', 2)

    const inbox = await mem.listInbox({ actorUserId: 'a' })
    assert.equal(inbox.ok, true)
    if (!inbox.ok) return
    assert.equal(inbox.rows.length, 1)
    assert.equal(inbox.rows[0]?.unread, 2)
    assert.equal(inbox.rows[0]?.lastPreview, 'm5')

    const marked = await mem.markRead({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      lastReadSeq: 5,
    })
    assert.equal(marked.ok, true)
    if (!marked.ok) return
    assert.equal(marked.lastReadSeq, 5)
    assert.equal(marked.unread, 0)

    const after = await mem.listInbox({ actorUserId: 'a' })
    assert.equal(after.ok, true)
    if (!after.ok) return
    assert.equal(after.rows[0]?.unread, 0)

    mem.setLastReadSeq(opened.conversation.id, 'b', 5)
    const thread = await mem.listMessages({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
    })
    assert.equal(thread.ok, true)
    if (!thread.ok) return
    assert.equal(thread.otherLastReadSeq, 5)
    assert.equal(
      dmSeen({
        kind: 'dm',
        latestOwnSeq: 5,
        otherLastReadSeq: thread.otherLastReadSeq ?? 0,
      }),
      true,
    )

    mem.setLastReadSeq(opened.conversation.id, 'b', 4)
    const behind = await mem.listMessages({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
    })
    assert.equal(behind.ok, true)
    if (!behind.ok) return
    assert.equal(
      dmSeen({
        kind: 'dm',
        latestOwnSeq: 5,
        otherLastReadSeq: behind.otherLastReadSeq ?? 0,
      }),
      false,
    )

    const later = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'c' })
    assert.equal(later.ok, true)
    if (!later.ok) return
    const laterSend = await mem.sendMessage({
      actorUserId: 'c',
      conversationId: later.conversation.id,
      body: 'later',
      clientKey: 'k-later',
    })
    assert.equal(laterSend.ok, true)
    const ordered = await mem.listInbox({ actorUserId: 'a' })
    assert.equal(ordered.ok, true)
    if (!ordered.ok) return
    assert.deepEqual(
      ordered.rows.map((row) => row.conversationId),
      [later.conversation.id, opened.conversation.id],
    )
  })

  it('caps markRead, refuses a non-member, and hides Seen on a group thread', async () => {
    const mem = createChatMemory({
      now: () => new Date('2026-12-20T02:00:00.000Z'),
    })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    for (let seq = 1; seq <= 5; seq += 1) {
      const sent = await mem.sendMessage({
        actorUserId: 'a',
        conversationId: opened.conversation.id,
        body: `own ${seq}`,
        clientKey: `own-${seq}`,
      })
      assert.equal(sent.ok, true)
    }

    const capped = await mem.markRead({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      lastReadSeq: 9,
    })
    assert.equal(capped.ok, true)
    if (!capped.ok) return
    assert.equal(capped.lastReadSeq, 5)
    assert.equal(mem.member(opened.conversation.id, 'a')?.lastReadSeq, 5)

    const backwards = await mem.markRead({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      lastReadSeq: 2,
    })
    assert.equal(backwards.ok, true)
    if (!backwards.ok) return
    assert.equal(backwards.lastReadSeq, 5)

    const strangerRead = await mem.markRead({
      actorUserId: 'c',
      conversationId: opened.conversation.id,
      lastReadSeq: 5,
    })
    assert.deepEqual(strangerRead, { ok: false, reason: 'not_member' })
    assert.equal(mem.member(opened.conversation.id, 'a')?.lastReadSeq, 5)

    const strangerThread = await mem.listMessages({
      actorUserId: 'c',
      conversationId: opened.conversation.id,
    })
    assert.deepEqual(strangerThread, { ok: false, reason: 'not_member' })

    const strangerInbox = await mem.listInbox({ actorUserId: 'c' })
    assert.equal(strangerInbox.ok, true)
    if (!strangerInbox.ok) return
    assert.equal(strangerInbox.rows.length, 0)

    const group = mem.insertGroup({
      title: 'Ops',
      adminUserId: 'a',
      memberUserIds: ['a', 'b'],
    })
    const groupSend = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: group.id,
      body: 'group hello',
      clientKey: 'g-1',
    })
    assert.equal(groupSend.ok, true)
    const groupThread = await mem.listMessages({
      actorUserId: 'a',
      conversationId: group.id,
    })
    assert.equal(groupThread.ok, true)
    if (!groupThread.ok) return
    assert.equal(groupThread.conversation.kind, 'group')
    assert.equal(groupThread.otherLastReadSeq, null)
    assert.equal(showsPerMessageSeen(groupThread.conversation.kind), false)
    assert.equal(
      dmSeen({
        kind: groupThread.conversation.kind,
        latestOwnSeq: 1,
        otherLastReadSeq: 1,
      }),
      false,
    )
  })
})
