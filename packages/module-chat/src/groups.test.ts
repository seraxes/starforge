import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createChatMemory } from './memory'
import {
  decideGroupAdd,
  nextGroupAdmin,
  showsPerMessageSeen,
} from './rules'

describe('chat groups', () => {
  it('sets firstVisibleSeq to last_seq + 1 and promotes the earliest remaining member', async () => {
    let tick = 0
    const mem = createChatMemory({
      now: () => new Date(Date.UTC(2026, 11, 20, 0, 0, tick++)),
    })
    const created = await mem.createGroup({ actorUserId: 'a', title: 'Ops' })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(created.conversation.kind, 'group')
    assert.equal(created.conversation.userLow, null)
    assert.equal(created.conversation.userHigh, null)
    assert.equal(created.conversation.adminUserId, 'a')
    assert.equal(mem.member(created.conversation.id, 'a')?.firstVisibleSeq, 1)

    mem.setLastSeq(created.conversation.id, 10)
    const added = await mem.addGroupMember({
      actorUserId: 'a',
      conversationId: created.conversation.id,
      userId: 'b',
    })
    assert.equal(added.ok, true)
    if (!added.ok) return
    assert.equal(added.member.firstVisibleSeq, 11)
    assert.equal(mem.member(created.conversation.id, 'b')?.firstVisibleSeq, 11)

    const later = await mem.addGroupMember({
      actorUserId: 'a',
      conversationId: created.conversation.id,
      userId: 'c',
    })
    assert.equal(later.ok, true)

    const left = await mem.leaveGroup({
      actorUserId: 'a',
      conversationId: created.conversation.id,
    })
    assert.equal(left.ok, true)
    if (!left.ok) return
    assert.equal(left.closed, false)
    assert.equal(left.adminUserId, 'b')
    assert.equal(mem.conversation(created.conversation.id)?.adminUserId, 'b')
    assert.equal(mem.member(created.conversation.id, 'a')?.leftAt != null, true)
    assert.equal(
      nextGroupAdmin([
        { userId: 'c', joinedAt: new Date('2026-12-20T00:00:03.000Z') },
        { userId: 'b', joinedAt: new Date('2026-12-20T00:00:02.000Z') },
      ]),
      'b',
    )

    const inbox = await mem.listInbox({ actorUserId: 'b' })
    assert.equal(inbox.ok, true)
    if (!inbox.ok) return
    assert.equal(inbox.rows[0]?.kind, 'group')
    assert.equal(inbox.rows[0]?.title, 'Ops')
    assert.equal(showsPerMessageSeen('group'), false)

    const renamed = await mem.renameGroup({
      actorUserId: 'b',
      conversationId: created.conversation.id,
      title: 'Ops desk',
    })
    assert.equal(renamed.ok, true)
    if (!renamed.ok) return
    assert.equal(renamed.conversation.title, 'Ops desk')
  })

  it('refuses member 33, a removed member, and a send on a closed conversation', async () => {
    const mem = createChatMemory({
      now: () => new Date('2026-12-20T06:00:00.000Z'),
    })
    const created = await mem.createGroup({ actorUserId: 'admin', title: 'Cap' })
    assert.equal(created.ok, true)
    if (!created.ok) return

    for (let n = 2; n <= 32; n += 1) {
      const added = await mem.addGroupMember({
        actorUserId: 'admin',
        conversationId: created.conversation.id,
        userId: `m${n}`,
      })
      assert.equal(added.ok, true)
    }
    assert.equal(mem.memberCount(created.conversation.id), 32)

    const refused = await mem.addGroupMember({
      actorUserId: 'admin',
      conversationId: created.conversation.id,
      userId: 'm33',
    })
    assert.deepEqual(refused, { ok: false, reason: 'refused' })
    assert.equal(mem.member(created.conversation.id, 'm33'), null)
    assert.equal(mem.memberCount(created.conversation.id), 32)
    assert.deepEqual(
      decideGroupAdd({
        memberCount: 32,
        cap: 32,
        lastSeq: 0,
        blocked: false,
        dmPolicy: 'everyone',
        senderIsFollowed: false,
        socialEnabled: false,
        chatDisabled: false,
      }),
      { ok: false, reason: 'cap' },
    )

    const removed = await mem.removeGroupMember({
      actorUserId: 'admin',
      conversationId: created.conversation.id,
      userId: 'm2',
    })
    assert.equal(removed.ok, true)
    const nextRead = await mem.listMessages({
      actorUserId: 'm2',
      conversationId: created.conversation.id,
    })
    assert.deepEqual(nextRead, { ok: false, reason: 'not_member' })

    const windowed = await mem.createGroup({ actorUserId: 'a', title: 'Window' })
    assert.equal(windowed.ok, true)
    if (!windowed.ok) return
    const before = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: windowed.conversation.id,
      body: 'before add',
      clientKey: 'w-1',
    })
    assert.equal(before.ok, true)
    const joined = await mem.addGroupMember({
      actorUserId: 'a',
      conversationId: windowed.conversation.id,
      userId: 'b',
    })
    assert.equal(joined.ok, true)
    const after = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: windowed.conversation.id,
      body: 'after add',
      clientKey: 'w-2',
    })
    assert.equal(after.ok, true)
    const visible = await mem.listMessages({
      actorUserId: 'b',
      conversationId: windowed.conversation.id,
    })
    assert.equal(visible.ok, true)
    if (!visible.ok) return
    assert.deepEqual(
      visible.messages.map((row) => row.body),
      ['after add'],
    )

    const solo = await mem.createGroup({ actorUserId: 'solo', title: 'Solo' })
    assert.equal(solo.ok, true)
    if (!solo.ok) return
    const closed = await mem.leaveGroup({
      actorUserId: 'solo',
      conversationId: solo.conversation.id,
    })
    assert.equal(closed.ok, true)
    if (!closed.ok) return
    assert.equal(closed.closed, true)
    assert.equal(mem.conversation(solo.conversation.id)?.closedAt != null, true)
    const beforeCount = mem.messageCount()
    const sendClosed = await mem.sendMessage({
      actorUserId: 'solo',
      conversationId: solo.conversation.id,
      body: 'too late',
      clientKey: 'closed-1',
    })
    assert.equal(sendClosed.ok, false)
    assert.equal(mem.messageCount(), beforeCount)
  })

  it('re-adds at the current tip and refuses a blocked add without writing', async () => {
    let tick = 0
    const mem = createChatMemory({
      now: () => new Date(Date.UTC(2026, 11, 20, 7, 0, tick++)),
      isSocialEnabled: async () => true,
      areBlocked: async (_a, b) => b === 'blocked',
      findFollow: async () => false,
    })
    const created = await mem.createGroup({ actorUserId: 'a', title: 'Readd' })
    assert.equal(created.ok, true)
    if (!created.ok) return
    const first = await mem.addGroupMember({
      actorUserId: 'a',
      conversationId: created.conversation.id,
      userId: 'b',
    })
    assert.equal(first.ok, true)
    const sent = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: created.conversation.id,
      body: 'tip',
      clientKey: 'r-1',
    })
    assert.equal(sent.ok, true)
    const removed = await mem.removeGroupMember({
      actorUserId: 'a',
      conversationId: created.conversation.id,
      userId: 'b',
    })
    assert.equal(removed.ok, true)
    const readded = await mem.addGroupMember({
      actorUserId: 'a',
      conversationId: created.conversation.id,
      userId: 'b',
    })
    assert.equal(readded.ok, true)
    if (!readded.ok) return
    assert.equal(readded.member.firstVisibleSeq, 2)

    const blocked = await mem.addGroupMember({
      actorUserId: 'a',
      conversationId: created.conversation.id,
      userId: 'blocked',
    })
    assert.deepEqual(blocked, { ok: false, reason: 'refused' })
    assert.equal(mem.member(created.conversation.id, 'blocked'), null)
  })
})
