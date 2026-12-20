import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { runChatDoor } from './door'
import {
  decideAttachment,
  decideDmStart,
  decideGroupAdd,
  decideSend,
  dmPair,
  dmSeen,
  isActiveMember,
  latestOwnSeq,
  markRead,
  needsHistoryFetch,
  nextSeq,
  pdfBytesMatch,
  seqVisible,
  showsPerMessageSeen,
  unreadCount,
} from './rules'

describe('chat', () => {
  it('runs the door when the pack is on and opens one sorted direct-message pair', async () => {
    let ran = false
    const door = await runChatDoor(true, () => {
      ran = true
      return dmPair('b', 'a')
    })
    assert.equal(door.ok, true)
    if (!door.ok) return
    assert.equal(ran, true)
    assert.deepEqual(door.value, { ok: true, low: 'a', high: 'b' })
    assert.deepEqual(nextSeq(3, 'new', null), { seq: 4, reused: false })
    assert.deepEqual(nextSeq(4, 'same', 'same'), { seq: 4, reused: true })
    assert.equal(needsHistoryFetch(4, 6), true)
    assert.equal(needsHistoryFetch(4, 5), false)
    assert.equal(seqVisible(1, 1), true)
    assert.equal(seqVisible(1, 2), false)
    assert.equal(isActiveMember(null), true)
    assert.equal(unreadCount({ lastSeq: 5, lastReadSeq: 2, tombstones: [3], firstVisibleSeq: 1 }), 2)
    assert.equal(unreadCount({ lastSeq: 5, lastReadSeq: 5, tombstones: [3], firstVisibleSeq: 1 }), 0)
    assert.equal(unreadCount({ lastSeq: 5, lastReadSeq: 0, tombstones: [], firstVisibleSeq: 4 }), 2)
    assert.equal(markRead(5, 5), 5)
    assert.equal(markRead(5, 3, 4), 4)
    assert.equal(
      dmSeen({ kind: 'dm', latestOwnSeq: 5, otherLastReadSeq: 5 }),
      true,
    )
    assert.equal(
      dmSeen({ kind: 'dm', latestOwnSeq: 5, otherLastReadSeq: 4 }),
      false,
    )
    assert.equal(showsPerMessageSeen('dm'), true)
    assert.equal(
      latestOwnSeq(
        [
          { seq: 4, senderId: 'a', deletedAt: null },
          { seq: 5, senderId: 'b', deletedAt: null },
        ],
        'a',
      ),
      4,
    )
    assert.equal(decideDmStart({
      blocked: false,
      dmPolicy: 'everyone',
      senderIsFollowed: false,
      socialEnabled: false,
      chatDisabled: false,
    }).ok, true)
    assert.equal(decideDmStart({
      blocked: false,
      dmPolicy: 'followers',
      senderIsFollowed: true,
      socialEnabled: true,
      chatDisabled: false,
    }).ok, true)
    assert.deepEqual(decideGroupAdd({
      memberCount: 2,
      cap: 32,
      lastSeq: 10,
      blocked: false,
      dmPolicy: 'everyone',
      senderIsFollowed: false,
      socialEnabled: false,
      chatDisabled: false,
    }), {
      ok: true,
      firstVisibleSeq: 11,
    })
    assert.equal(decideAttachment({ count: 0, mime: 'application/pdf', name: 'note.pdf' }).ok, true)
    assert.equal(pdfBytesMatch(new Uint8Array([0x25, 0x50, 0x44, 0x46])), true)
  })

  it('refuses a disabled pack, a self pair, an empty send, a non-member, and a fifth image', async () => {
    let ran = false
    const door = await runChatDoor(false, () => {
      ran = true
      return 'no'
    })
    assert.deepEqual(door, { ok: false, reason: 'disabled' })
    assert.equal(ran, false)
    assert.deepEqual(dmPair('a', 'a'), { ok: false, reason: 'self' })
    assert.equal(isActiveMember(new Date()), false)
    assert.deepEqual(decideSend({ member: false, body: 'hi', attachmentCount: 0 }), {
      ok: false,
      reason: 'not_member',
    })
    assert.deepEqual(decideSend({ member: true, body: '   ', attachmentCount: 0 }), {
      ok: false,
      reason: 'empty',
    })
    assert.deepEqual(decideSend({ member: true, body: 'x'.repeat(4001), attachmentCount: 0 }), {
      ok: false,
      reason: 'empty',
    })
    assert.equal(markRead(5, 9), 5)
    assert.equal(showsPerMessageSeen('group'), false)
    assert.equal(
      dmSeen({ kind: 'group', latestOwnSeq: 5, otherLastReadSeq: 5 }),
      false,
    )
    for (const refused of [
      decideDmStart({ blocked: true, dmPolicy: 'everyone', senderIsFollowed: true, socialEnabled: true, chatDisabled: false }),
      decideDmStart({ blocked: false, dmPolicy: 'nobody', senderIsFollowed: true, socialEnabled: true, chatDisabled: false }),
      decideDmStart({ blocked: false, dmPolicy: 'followers', senderIsFollowed: false, socialEnabled: false, chatDisabled: false }),
      decideDmStart({ blocked: false, dmPolicy: 'everyone', senderIsFollowed: true, socialEnabled: true, chatDisabled: true }),
    ]) {
      assert.deepEqual(refused, { ok: false, reason: 'refused' })
    }
    assert.deepEqual(decideGroupAdd({
      memberCount: 32,
      cap: 32,
      lastSeq: 10,
      blocked: false,
      dmPolicy: 'everyone',
      senderIsFollowed: false,
      socialEnabled: false,
      chatDisabled: false,
    }), {
      ok: false,
      reason: 'cap',
    })
    assert.deepEqual(decideGroupAdd({
      memberCount: 2,
      cap: 32,
      lastSeq: 10,
      blocked: true,
      dmPolicy: 'everyone',
      senderIsFollowed: true,
      socialEnabled: true,
      chatDisabled: false,
    }), {
      ok: false,
      reason: 'refused',
    })
    assert.deepEqual(decideAttachment({ count: 4, mime: 'image/png', name: 'a.png' }), {
      ok: false,
      reason: 'cap',
    })
    assert.equal(decideAttachment({ count: 0, mime: 'image/svg+xml', name: 'a.svg' }).ok, false)
    assert.equal(pdfBytesMatch(new Uint8Array([1, 2, 3, 4])), false)
  })
})
