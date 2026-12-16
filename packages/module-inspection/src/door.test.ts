import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { runInspectionDoor } from './door'

describe('runInspectionDoor (off door)', () => {
  it('returns immediately with disabled when Inspection is off and does not run work (failure path)', async () => {
    let called = 0
    const result = await runInspectionDoor(false, () => {
      called += 1
      return { status: 'should_not_run' }
    })
    assert.deepEqual(result, { ok: false, reason: 'disabled' })
    assert.equal(called, 0)
  })

  it('runs work when Inspection is on (success path)', async () => {
    let called = 0
    const result = await runInspectionDoor(true, async () => {
      called += 1
      return { ready: true }
    })
    assert.equal(called, 1)
    assert.deepEqual(result, { ok: true, value: { ready: true } })
  })
})
