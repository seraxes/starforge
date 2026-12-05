import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { reconcileBookingWeek, type WeekShiftKey } from './week-reconcile'

function row(
  date: string,
  vehicleKey: string,
  driverKey: string,
  status: string,
): WeekShiftKey {
  return { date, vehicleKey, driverKey, status }
}

describe('reconcileBookingWeek', () => {
  it('refuses an empty export and reports nothing matched (failure path)', () => {
    const result = reconcileBookingWeek({
      exportRows: [],
      shifts: [row('2026-12-07', 'veh_1', 'drv_1', 'sent')],
      rentals: [{ date: '2026-12-07', vehicleKey: 'veh_1', label: 'Rented' }],
    })
    assert.equal(result.ok, false)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateCells, 0)
    assert.deepEqual(result.mismatches, [])
  })

  it('counts one matching row (success path)', () => {
    const shift = row('2026-12-07', 'veh_1', 'drv_1', 'sent')
    const result = reconcileBookingWeek({
      exportRows: [shift],
      shifts: [shift],
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 1)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateCells, 0)
  })

  it('reports a Starforge-only row and an export-only row as misses (failure path)', () => {
    const result = reconcileBookingWeek({
      exportRows: [row('2026-12-07', 'veh_1', 'drv_1', 'sent')],
      shifts: [row('2026-12-08', 'veh_2', 'drv_2', 'accepted')],
    })
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 1)
    assert.equal(result.missingInExport, 1)
    assert.equal(
      result.mismatches.filter((row) => row.side === 'export' && row.reason === 'missing').length,
      1,
    )
    assert.equal(
      result.mismatches.filter((row) => row.side === 'starforge' && row.reason === 'missing')
        .length,
      1,
    )
  })

  it('treats a second cell for the same date and vehicle as a duplicate, not a second match (failure path)', () => {
    const first = row('2026-12-07', 'veh_1', 'drv_1', 'sent')
    const result = reconcileBookingWeek({
      exportRows: [first, row('2026-12-07', 'veh_1', 'drv_2', 'accepted')],
      shifts: [first, row('2026-12-07', 'veh_1', 'drv_2', 'accepted')],
    })
    assert.equal(result.matched, 1)
    assert.equal(result.duplicateCells, 1)
    assert.equal(result.missingInExport, 1)
    assert.equal(result.mismatches.some((row) => row.reason === 'duplicate'), true)
  })

  it('does not match accepted with accepted_changed (failure path)', () => {
    const result = reconcileBookingWeek({
      exportRows: [row('2026-12-07', 'veh_1', 'drv_1', 'accepted')],
      shifts: [row('2026-12-07', 'veh_1', 'drv_1', 'accepted_changed')],
    })
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 1)
    assert.equal(result.missingInExport, 1)
  })

  it('does not count a rental cell as a shift (success path)', () => {
    const shift = row('2026-12-07', 'veh_1', 'drv_1', 'sent')
    const without = reconcileBookingWeek({
      exportRows: [shift],
      shifts: [shift],
    })
    const withRental = reconcileBookingWeek({
      exportRows: [shift],
      shifts: [shift],
      rentals: [{ date: '2026-12-07', vehicleKey: 'veh_9', label: 'Rented' }],
    })
    assert.equal(withRental.matched, without.matched)
    assert.equal(withRental.missingInStarforge, 0)
    assert.equal(withRental.missingInExport, 0)
    assert.equal(withRental.duplicateCells, 0)
  })
})
