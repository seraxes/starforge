import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { decideRecord, emailChannelAllows, unreadCount, type NotificationRow } from './rules'

describe('notifications', () => {
  it('records an unread bell row and publishes ids only', () => {
    const decision = decideRecord({
      userId: 'bob',
      kind: 'friend.requested',
      sourceModule: 'product:social',
      sourceId: 'fr-1',
      pref: null,
      now: new Date('2026-12-16T00:00:00.000Z'),
      newId: () => 'ntf-1',
    })
    assert.equal(decision.action, 'insert')
    if (decision.action !== 'insert') return
    assert.deepEqual(decision.publish, { userId: 'bob', id: 'ntf-1' })
    assert.equal(Object.keys(decision.publish).join(','), 'userId,id')
    const rows: NotificationRow[] = [decision.row]
    assert.equal(unreadCount(rows, 'bob'), 1)
    assert.equal(emailChannelAllows(null), true)
  })

  it('skips the bell and the email when that channel is off, and refuses an unknown kind', () => {
    const off = decideRecord({
      userId: 'bob',
      kind: 'comment',
      sourceModule: 'product:social',
      sourceId: 'c-1',
      pref: { inApp: false, email: false },
    })
    assert.deepEqual(off, { action: 'skip', reason: 'in_app_off' })
    assert.equal(emailChannelAllows({ inApp: true, email: false }), false)
    const unknown = decideRecord({
      userId: 'bob',
      kind: 'badge',
      sourceModule: 'product:social',
      sourceId: 'x',
      pref: null,
    })
    assert.deepEqual(unknown, { action: 'skip', reason: 'invalid' })
    assert.equal(unreadCount([], 'bob'), 0)
  })
})
