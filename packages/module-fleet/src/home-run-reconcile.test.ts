import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { reconcileHomeRun, type HomeRunRowKey } from './home-run-reconcile'

function claim(
  overrides: Partial<HomeRunRowKey> & Pick<HomeRunRowKey, 'shiftKey'>,
): HomeRunRowKey {
  return {
    tookUserKey: 'took_1',
    returnUserKey: 'return_1',
    returnDate: '2026-12-07',
    leg1Km: 50,
    leg1FreeKm: 20,
    leg1Rate: 120,
    leg1Amount: 3600,
    leg2Km: 40,
    leg2FreeKm: 20,
    leg2Rate: 120,
    leg2Amount: 2400,
    status: 'pending',
    ...overrides,
  }
}

describe('reconcileHomeRun', () => {
  it('refuses an empty export and reports nothing matched (failure path)', () => {
    const result = reconcileHomeRun({
      exportRows: [],
      claims: [claim({ shiftKey: 'shift_1' })],
    })
    assert.equal(result.ok, false)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
    assert.deepEqual(result.mismatches, [])
  })

  it('counts one claim with the same shift, users, date, both legs, and status as matched (success path)', () => {
    const result = reconcileHomeRun({
      exportRows: [
        claim({
          shiftKey: '  shift_1  ',
          tookUserKey: '  took_1  ',
          returnUserKey: '  return_1  ',
          returnDate: '  2026-12-07  ',
          status: '  pending  ',
        }),
      ],
      claims: [claim({ shiftKey: 'shift_1' })],
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 1)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
  })

  it('treats a different amount or status as a miss on both sides (failure path)', () => {
    const amountMiss = reconcileHomeRun({
      exportRows: [claim({ shiftKey: 'shift_1', leg1Amount: 3600 })],
      claims: [claim({ shiftKey: 'shift_1', leg1Amount: 3500 })],
    })
    assert.equal(amountMiss.matched, 0)
    assert.equal(amountMiss.missingInStarforge, 1)
    assert.equal(amountMiss.missingInExport, 1)

    const statusMiss = reconcileHomeRun({
      exportRows: [claim({ shiftKey: 'shift_1', status: 'pending' })],
      claims: [claim({ shiftKey: 'shift_1', status: 'approved' })],
    })
    assert.equal(statusMiss.matched, 0)
    assert.equal(statusMiss.missingInStarforge, 1)
    assert.equal(statusMiss.missingInExport, 1)
    assert.equal(
      statusMiss.mismatches.filter((entry) => entry.side === 'export' && entry.reason === 'missing')
        .length,
      1,
    )
    assert.equal(
      statusMiss.mismatches.filter(
        (entry) => entry.side === 'starforge' && entry.reason === 'missing',
      ).length,
      1,
    )
  })

  it('reports a Starforge-only claim and an export-only claim as misses (failure path)', () => {
    const result = reconcileHomeRun({
      exportRows: [claim({ shiftKey: 'shift_export' })],
      claims: [claim({ shiftKey: 'shift_sf' })],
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

  it('treats a second row with the same shift key as a duplicate, not a second match (failure path)', () => {
    const first = claim({ shiftKey: 'shift_1' })
    const result = reconcileHomeRun({
      exportRows: [
        first,
        claim({
          shiftKey: '  shift_1  ',
          tookUserKey: 'took_2',
          status: 'approved',
          leg1Amount: 999,
        }),
      ],
      claims: [first],
    })
    assert.equal(result.matched, 1)
    assert.equal(result.duplicateRows, 1)
    assert.equal(result.missingInExport, 0)
    assert.equal(
      result.mismatches.some(
        (entry) =>
          entry.reason === 'duplicate' &&
          entry.shiftKey === 'shift_1' &&
          entry.tookUserKey === 'took_2',
      ),
      true,
    )
  })

  it('treats an empty shift key as a miss and does not match another empty key (failure path)', () => {
    const result = reconcileHomeRun({
      exportRows: [
        claim({ shiftKey: '', tookUserKey: 'took_1' }),
        claim({ shiftKey: '   ', tookUserKey: 'took_2' }),
      ],
      claims: [claim({ shiftKey: '', tookUserKey: 'took_1' })],
    })
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 1)
    assert.equal(result.duplicateRows, 1)
    assert.equal(result.missingInExport, 1)
  })

  it('treats a status outside pending, approved, and denied as a miss (failure path)', () => {
    const result = reconcileHomeRun({
      exportRows: [claim({ shiftKey: 'shift_1', status: 'paid' })],
      claims: [claim({ shiftKey: 'shift_1', status: 'pending' })],
    })
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 1)
    assert.equal(result.missingInExport, 1)
  })

  it('does not compare rentals — only home-run claim fields (success path)', () => {
    const claims = [
      claim({ shiftKey: 'shift_1' }),
      claim({ shiftKey: 'shift_2', status: 'approved', leg1Amount: 0, leg2Amount: 0 }),
    ]
    const result = reconcileHomeRun({
      exportRows: claims,
      claims,
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 2)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    for (const entry of result.mismatches) {
      assert.ok('shiftKey' in entry)
      assert.ok('tookUserKey' in entry)
      assert.ok('returnUserKey' in entry)
      assert.ok('returnDate' in entry)
      assert.ok('leg1Amount' in entry)
      assert.ok('status' in entry)
      assert.equal('vehicleKey' in entry, false)
      assert.equal('companyKey' in entry, false)
      assert.equal('date' in entry, false)
    }
  })
})
