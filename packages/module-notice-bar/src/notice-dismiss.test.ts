import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  NOTICE_DISMISS_STORAGE_KEY,
  noticeDismissToken,
  readNoticeDismissed,
  writeNoticeDismissed,
  type NoticeDismissStore,
} from './dismiss'

function memoryStore(): NoticeDismissStore & { map: Map<string, string> } {
  const map = new Map<string, string>()
  return {
    map,
    getItem(key) {
      return map.has(key) ? map.get(key)! : null
    },
    setItem(key, value) {
      map.set(key, value)
    },
  }
}

describe('notice bar dismiss', () => {
  it('remembers a closed notice for that title and message (success path)', () => {
    const storage = memoryStore()
    const token = noticeDismissToken('Starforge modules', 'Extension modules are on.')
    assert.equal(writeNoticeDismissed(storage, token), true)
    assert.equal(storage.map.get(NOTICE_DISMISS_STORAGE_KEY), token)
    assert.equal(readNoticeDismissed(storage, token), true)
  })

  it('shows the bar again when the message changed or storage is blocked (failure path)', () => {
    const storage = memoryStore()
    const token = noticeDismissToken('Starforge modules', 'Extension modules are on.')
    writeNoticeDismissed(storage, token)
    assert.equal(
      readNoticeDismissed(storage, noticeDismissToken('Starforge modules', 'A new notice.')),
      false,
    )
    assert.equal(readNoticeDismissed(storage, noticeDismissToken('Other', 'Extension modules are on.')), false)
    assert.equal(readNoticeDismissed(memoryStore(), token), false)

    const blocked: NoticeDismissStore = {
      getItem() {
        throw new Error('blocked')
      },
      setItem() {
        throw new Error('blocked')
      },
    }
    assert.equal(readNoticeDismissed(blocked, token), false)
    assert.equal(writeNoticeDismissed(blocked, token), false)
  })
})
