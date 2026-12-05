import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { reconcileHoliday, type HolidayRowKey } from './holiday-reconcile'

function annual(month: number, day: number): HolidayRowKey {
  return { kind: 'annual', month, day, onceDate: '', easterOffset: 0 }
}

function once(onceDate: string): HolidayRowKey {
  return { kind: 'once', month: 0, day: 0, onceDate, easterOffset: 0 }
}

function easter(easterOffset: number): HolidayRowKey {
  return { kind: 'easter', month: 0, day: 0, onceDate: '', easterOffset }
}

describe('reconcileHoliday', () => {
  it('refuses an empty export and reports nothing matched (failure path)', () => {
    const result = reconcileHoliday({
      exportRows: [],
      holidays: [annual(12, 25)],
    })
    assert.equal(result.ok, false)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
    assert.deepEqual(result.mismatches, [])
  })

  it('counts one annual, one once, and one easter offset as matched (success path)', () => {
    const holidays = [annual(12, 25), once('2026-05-01'), easter(-2)]
    const result = reconcileHoliday({
      exportRows: holidays,
      holidays,
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 3)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
  })

  it('reports a Starforge-only row and an export-only row as misses (failure path)', () => {
    const result = reconcileHoliday({
      exportRows: [annual(12, 25)],
      holidays: [easter(50)],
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

  it('treats a second annual month/day as a duplicate, not a second match (failure path)', () => {
    const first = annual(12, 25)
    const result = reconcileHoliday({
      exportRows: [first, annual(12, 25)],
      holidays: [first],
    })
    assert.equal(result.matched, 1)
    assert.equal(result.duplicateRows, 1)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.mismatches.some((entry) => entry.reason === 'duplicate'), true)
  })

  it('treats a second easter offset as a duplicate, not a second match (failure path)', () => {
    const first = easter(1)
    const result = reconcileHoliday({
      exportRows: [first, easter(1)],
      holidays: [first],
    })
    assert.equal(result.matched, 1)
    assert.equal(result.duplicateRows, 1)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.mismatches.some((entry) => entry.reason === 'duplicate'), true)
  })

  it('keeps distinct easter offsets as separate rows (success path)', () => {
    const holidays = [easter(-2), easter(1), easter(50)]
    const result = reconcileHoliday({
      exportRows: holidays,
      holidays,
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 3)
    assert.equal(result.duplicateRows, 0)
  })

  it('treats a kind outside annual, once, and easter as a miss (failure path)', () => {
    const result = reconcileHoliday({
      exportRows: [{ kind: 'weekly', month: 1, day: 1, onceDate: '', easterOffset: 0 }],
      holidays: [annual(1, 1)],
    })
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 1)
    assert.equal(result.missingInExport, 1)
  })
})
