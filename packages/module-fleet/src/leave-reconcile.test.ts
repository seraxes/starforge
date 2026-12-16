import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { reconcileLeave, type LeaveRowKey } from './leave-reconcile'

function row(date: string, userKey: string): LeaveRowKey {
  return { date, userKey }
}

describe('reconcileLeave', () => {
  it('refuses an empty export and reports nothing matched (failure path)', () => {
    const result = reconcileLeave({
      exportRows: [],
      leave: [row('2026-12-07', 'user_1')],
    })
    assert.equal(result.ok, false)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
    assert.deepEqual(result.mismatches, [])
  })

  it('counts one matching row (success path)', () => {
    const leave = row('2026-12-07', 'user_1')
    const result = reconcileLeave({
      exportRows: [leave],
      leave: [leave],
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 1)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
  })

  it('reports a Starforge-only row and an export-only row as misses (failure path)', () => {
    const result = reconcileLeave({
      exportRows: [row('2026-12-07', 'user_1')],
      leave: [row('2026-12-08', 'user_2')],
    })
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 1)
    assert.equal(result.missingInExport, 1)
    assert.equal(
      result.mismatches.filter((entry) => entry.side === 'export' && entry.reason === 'missing')
        .length,
      1,
    )
    assert.equal(
      result.mismatches.filter((entry) => entry.side === 'starforge' && entry.reason === 'missing')
        .length,
      1,
    )
  })

  it('treats a second row for the same date and user as a duplicate, not a second match (failure path)', () => {
    const first = row('2026-12-07', 'user_1')
    const result = reconcileLeave({
      exportRows: [first, row('2026-12-07', 'user_1')],
      leave: [first],
    })
    assert.equal(result.matched, 1)
    assert.equal(result.duplicateRows, 1)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.mismatches.some((entry) => entry.reason === 'duplicate'), true)
  })
})
