import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { runSupportDoor } from './door'

describe('runSupportDoor (off door)', () => {
  it('returns immediately with disabled when Support is off and does not run work (failure path)', async () => {
    let called = 0
    const result = await runSupportDoor(false, () => {
      called += 1
      return { open: 1, overdue: 0, unassigned: 0 }
    })
    assert.deepEqual(result, { ok: false, reason: 'disabled' })
    assert.equal(called, 0)
  })

  it('runs work when Support is on (success path)', async () => {
    let called = 0
    const result = await runSupportDoor(true, async () => {
      called += 1
      return { open: 0, overdue: 0, unassigned: 0 }
    })
    assert.equal(called, 1)
    assert.deepEqual(result, {
      ok: true,
      value: { open: 0, overdue: 0, unassigned: 0 },
    })
  })
})
