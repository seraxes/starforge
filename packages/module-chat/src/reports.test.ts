import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createChatMemory } from './memory'
import { decideChatQueueAccess, parseChatReportSnapshot } from './rules'

describe('chat reports and tombstone', () => {
  it('stores the target body and five preceding bodies, and a sender tombstone leaves the snapshot', async () => {
    let tick = 0
    const mem = createChatMemory({
      now: () => new Date(Date.UTC(2026, 11, 20, 4, 0, tick++)),
    })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return

    for (let seq = 1; seq <= 6; seq += 1) {
      const sent = await mem.sendMessage({
        actorUserId: seq % 2 === 0 ? 'b' : 'a',
        conversationId: opened.conversation.id,
        body: `body-${seq}`,
        clientKey: `k-${seq}`,
      })
      assert.equal(sent.ok, true)
    }

    const target = mem.findBySeq(opened.conversation.id, 6)
    assert.ok(target)
    const reported = await mem.reportMessage({
      actorUserId: 'a',
      messageId: target!.id,
      reason: 'spam',
    })
    assert.equal(reported.ok, true)
    if (!reported.ok) return
    const snapshot = parseChatReportSnapshot(reported.report.snapshot)
    assert.equal(snapshot.length, 6)
    assert.deepEqual(
      snapshot.map((row) => row.body),
      ['body-1', 'body-2', 'body-3', 'body-4', 'body-5', 'body-6'],
    )
    assert.equal(snapshot[5]?.body, 'body-6')

    const tombstoned = await mem.tombstoneMessage({
      actorUserId: 'b',
      messageId: target!.id,
    })
    assert.equal(tombstoned.ok, true)
    if (!tombstoned.ok) return
    assert.equal(tombstoned.message.body, '')
    assert.ok(tombstoned.message.deletedAt)
    assert.equal(tombstoned.message.seq, 6)
    assert.equal(mem.message(target!.id)?.body, '')
    assert.equal(mem.message(target!.id)?.seq, 6)

    const kept = mem.report(reported.report.id)
    assert.ok(kept)
    const keptSnapshot = parseChatReportSnapshot(kept!.snapshot)
    assert.equal(keptSnapshot[5]?.body, 'body-6')
    assert.equal(keptSnapshot.length, 6)

    assert.equal(
      decideChatQueueAccess({ isAppAdmin: true, canAccessAdminChat: false }),
      true,
    )
    const queue = await mem.listChatReports({ isAppAdmin: true })
    assert.equal(queue.ok, true)
    if (!queue.ok) return
    assert.equal(queue.reports.length, 1)
  })

  it('refuses an app admin who is not a member, and a staff tombstone with no open report', async () => {
    const mem = createChatMemory({
      now: () => new Date('2026-12-20T05:00:00.000Z'),
    })
    const opened = await mem.openOrCreateDm({ actorUserId: 'a', otherUserId: 'b' })
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    const sent = await mem.sendMessage({
      actorUserId: 'a',
      conversationId: opened.conversation.id,
      body: 'keep me',
      clientKey: 'k-keep',
    })
    assert.equal(sent.ok, true)
    if (!sent.ok) return

    const adminInbox = await mem.listInbox({
      actorUserId: 'admin',
      forUserId: 'a',
      isAppAdmin: true,
      canManageChat: true,
    })
    assert.deepEqual(adminInbox, { ok: false, reason: 'not_member' })

    const adminOwnInbox = await mem.listInbox({
      actorUserId: 'admin',
      isAppAdmin: true,
      canManageChat: true,
    })
    assert.equal(adminOwnInbox.ok, true)
    if (!adminOwnInbox.ok) return
    assert.equal(
      adminOwnInbox.rows.some((row) => row.conversationId === opened.conversation.id),
      false,
    )

    const adminThread = await mem.listMessages({
      actorUserId: 'admin',
      conversationId: opened.conversation.id,
      isAppAdmin: true,
      canManageChat: true,
    })
    assert.deepEqual(adminThread, { ok: false, reason: 'not_member' })

    const before = mem.message(sent.message.id)
    const refused = await mem.tombstoneMessage({
      actorUserId: 'admin',
      messageId: sent.message.id,
      isAppAdmin: true,
      canManageChat: true,
    })
    assert.deepEqual(refused, { ok: false, reason: 'refused' })
    assert.equal(mem.message(sent.message.id)?.body, before?.body)
    assert.equal(mem.message(sent.message.id)?.deletedAt, null)
    assert.equal(mem.message(sent.message.id)?.seq, 1)
    assert.equal(mem.reportCount(), 0)
  })
})
