import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { reconcileRental, type RentalRowKey } from './rental-reconcile'

function rental(
  date: string,
  vehicleKey: string,
  companyKey: string,
  label = '',
  note = '',
): RentalRowKey {
  return { date, vehicleKey, companyKey, label, note }
}

describe('reconcileRental', () => {
  it('refuses an empty export and reports nothing matched (failure path)', () => {
    const result = reconcileRental({
      exportRows: [],
      rentals: [rental('2026-12-07', 'veh_1', 'co_1', 'Acme', 'note')],
    })
    assert.equal(result.ok, false)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
    assert.deepEqual(result.mismatches, [])
  })

  it('counts one rental with the same date, vehicle, company, label, and note as matched (success path)', () => {
    const result = reconcileRental({
      exportRows: [rental('  2026-12-07  ', '  veh_1  ', '  co_1  ', '  Acme  ', '  note  ')],
      rentals: [rental('2026-12-07', 'veh_1', 'co_1', 'Acme', 'note')],
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 1)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
  })

  it('treats a company, label, or note that differs as a miss on both sides (failure path)', () => {
    const result = reconcileRental({
      exportRows: [rental('2026-12-07', 'veh_1', 'co_1', 'Acme', 'note-a')],
      rentals: [rental('2026-12-07', 'veh_1', 'co_1', 'Acme', 'note-b')],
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

  it('reports a Starforge-only rental and an export-only rental as misses (failure path)', () => {
    const result = reconcileRental({
      exportRows: [rental('2026-12-07', 'veh_export', 'co_1', 'Export', '')],
      rentals: [rental('2026-12-08', 'veh_sf', 'co_2', 'Starforge', '')],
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

  it('treats a second row with the same date and vehicle as a duplicate, not a second match (failure path)', () => {
    const first = rental('2026-12-07', 'veh_1', 'co_1', 'Acme', 'note')
    const result = reconcileRental({
      exportRows: [first, rental('  2026-12-07  ', '  veh_1  ', 'co_2', 'Other', 'x')],
      rentals: [first],
    })
    assert.equal(result.matched, 1)
    assert.equal(result.duplicateRows, 1)
    assert.equal(result.missingInExport, 0)
    assert.equal(
      result.mismatches.some(
        (entry) =>
          entry.reason === 'duplicate' &&
          entry.date === '2026-12-07' &&
          entry.vehicleKey === 'veh_1',
      ),
      true,
    )
  })

  it('treats an empty vehicle key as a miss and does not match another empty cell (failure path)', () => {
    const result = reconcileRental({
      exportRows: [rental('2026-12-07', '', 'co_1', 'Acme', ''), rental('2026-12-07', '   ', 'co_2')],
      rentals: [rental('2026-12-07', '', 'co_1', 'Acme', '')],
    })
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 1)
    assert.equal(result.duplicateRows, 1)
    assert.equal(result.missingInExport, 1)
  })

  it('does not compare shifts — only rental cell fields (success path)', () => {
    const rentals = [
      rental('2026-12-07', 'veh_1', 'co_1', 'Acme', 'note'),
      rental('2026-12-08', 'veh_2', 'co_2', 'Beta', ''),
    ]
    const result = reconcileRental({
      exportRows: rentals,
      rentals,
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 2)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    for (const entry of result.mismatches) {
      assert.ok('date' in entry)
      assert.ok('vehicleKey' in entry)
      assert.ok('companyKey' in entry)
      assert.ok('label' in entry)
      assert.ok('note' in entry)
      assert.equal('driverKey' in entry, false)
      assert.equal('status' in entry, false)
      assert.equal('shiftType' in entry, false)
    }
  })
})
