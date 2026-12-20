import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  dmSeen as packDmSeen,
  latestOwnSeq as packLatestOwnSeq,
  needsHistoryFetch as packNeedsHistoryFetch,
  parseChatReportSnapshot as packParseChatReportSnapshot,
  sendAttemptKey as packSendAttemptKey,
  sendAttemptSignature as packSendAttemptSignature,
  showsPerMessageSeen as packShowsPerMessageSeen,
} from '../../../packages/module-chat/src/rules'
import {
  dmSeen,
  latestOwnSeq,
  needsHistoryFetch,
  parseChatReportSnapshot,
  sendAttemptKey,
  sendAttemptSignature,
  showsPerMessageSeen,
} from './client-rules'

describe('chat host client-rules', () => {
  it('matches the pack helpers the inbox UI calls', () => {
    assert.equal(needsHistoryFetch(3, 5), packNeedsHistoryFetch(3, 5))
    assert.equal(showsPerMessageSeen('dm'), packShowsPerMessageSeen('dm'))
    assert.equal(showsPerMessageSeen('group'), packShowsPerMessageSeen('group'))
    const signature = sendAttemptSignature('c1', ' hi ', ['m1'])
    assert.equal(signature, packSendAttemptSignature('c1', ' hi ', ['m1']))
    const first = sendAttemptKey(null, signature, () => 'k1')
    const retry = sendAttemptKey(first, signature, () => 'k2')
    assert.deepEqual(retry, packSendAttemptKey(first, signature, () => 'k2'))
    assert.equal(retry.key, 'k1')
    const messages = [
      { seq: 1, senderId: 'a', deletedAt: null },
      { seq: 2, senderId: 'b', deletedAt: null },
      { seq: 3, senderId: 'a', deletedAt: new Date() },
    ]
    assert.equal(latestOwnSeq(messages, 'a'), packLatestOwnSeq(messages, 'a'))
    assert.equal(
      dmSeen({ kind: 'dm', latestOwnSeq: 1, otherLastReadSeq: 1 }),
      packDmSeen({ kind: 'dm', latestOwnSeq: 1, otherLastReadSeq: 1 }),
    )
    const raw = JSON.stringify([
      { id: 'm1', seq: 1, senderId: 'a', body: 'hi', deleted: false },
    ])
    assert.deepEqual(parseChatReportSnapshot(raw), packParseChatReportSnapshot(raw))
  })

  it('returns an empty snapshot when the stored JSON is not a list', () => {
    assert.deepEqual(parseChatReportSnapshot('not-json'), [])
    assert.deepEqual(parseChatReportSnapshot('{"id":"m1"}'), [])
    assert.deepEqual(packParseChatReportSnapshot('not-json'), [])
  })
})
