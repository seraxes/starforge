import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { reconcileDelayReport, type DelayReportRowKey } from './delay-report-reconcile'

function delayReport(
  overrides: Partial<DelayReportRowKey> & Pick<DelayReportRowKey, 'sourceKey'>,
): DelayReportRowKey {
  return {
    userKey: 'user_1',
    depot: 'BUD',
    cargoKey: 'cargo_1',
    customer: 'Acme',
    minutes: 30,
    reason: 'traffic',
    status: 'new',
    ...overrides,
  }
}

describe('reconcileDelayReport', () => {
  it('refuses an empty export and reports nothing matched (failure path)', () => {
    const result = reconcileDelayReport({
      exportRows: [],
      tickets: [delayReport({ sourceKey: 'delay_1' })],
    })
    assert.equal(result.ok, false)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
    assert.deepEqual(result.mismatches, [])
  })

  it('counts one delay_report row with the same source, user, depot, cargo, customer, minutes, reason, and status as matched (success path)', () => {
    const result = reconcileDelayReport({
      exportRows: [
        delayReport({
          sourceKey: '  delay_1  ',
          userKey: '  user_1  ',
          depot: '  BUD  ',
          cargoKey: '  cargo_1  ',
          customer: '  Acme  ',
          minutes: 30,
          reason: '  traffic  ',
          status: '  new  ',
        }),
      ],
      tickets: [delayReport({ sourceKey: 'delay_1' })],
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 1)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
  })

  it('treats a different minute count or reason as a miss on both sides (failure path)', () => {
    const minutesMiss = reconcileDelayReport({
      exportRows: [delayReport({ sourceKey: 'delay_1', minutes: 30 })],
      tickets: [delayReport({ sourceKey: 'delay_1', minutes: 31 })],
    })
    assert.equal(minutesMiss.matched, 0)
    assert.equal(minutesMiss.missingInStarforge, 1)
    assert.equal(minutesMiss.missingInExport, 1)

    const reasonMiss = reconcileDelayReport({
      exportRows: [delayReport({ sourceKey: 'delay_1', reason: 'traffic' })],
      tickets: [delayReport({ sourceKey: 'delay_1', reason: 'breakdown' })],
    })
    assert.equal(reasonMiss.matched, 0)
    assert.equal(reasonMiss.missingInStarforge, 1)
    assert.equal(reasonMiss.missingInExport, 1)
    assert.equal(
      reasonMiss.mismatches.filter(
        (entry) => entry.side === 'export' && entry.reason === 'missing',
      ).length,
      1,
    )
    assert.equal(
      reasonMiss.mismatches.filter(
        (entry) => entry.side === 'starforge' && entry.reason === 'missing',
      ).length,
      1,
    )
  })

  it('reports a Starforge-only row and an export-only row as misses (failure path)', () => {
    const result = reconcileDelayReport({
      exportRows: [delayReport({ sourceKey: 'delay_export' })],
      tickets: [delayReport({ sourceKey: 'delay_sf' })],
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

  it('treats a second row with the same source key as a duplicate, not a second match (failure path)', () => {
    const first = delayReport({ sourceKey: 'delay_1' })
    const result = reconcileDelayReport({
      exportRows: [
        first,
        delayReport({
          sourceKey: '  delay_1  ',
          userKey: 'user_2',
          depot: 'DEB',
          cargoKey: 'cargo_2',
          customer: 'Beta',
          minutes: 60,
          reason: 'weather',
          status: 'done',
        }),
      ],
      tickets: [first],
    })
    assert.equal(result.matched, 1)
    assert.equal(result.duplicateRows, 1)
    assert.equal(result.missingInExport, 0)
    assert.equal(
      result.mismatches.some(
        (entry) =>
          entry.reason === 'duplicate' &&
          entry.sourceKey === 'delay_1' &&
          entry.userKey === 'user_2' &&
          entry.depot === 'DEB' &&
          entry.reportReason === 'weather',
      ),
      true,
    )
  })

  it('treats an empty source key, minutes of 0, minutes of 1441, and status Submitted as misses (failure path)', () => {
    const emptyKey = reconcileDelayReport({
      exportRows: [
        delayReport({ sourceKey: '', userKey: 'user_1' }),
        delayReport({ sourceKey: '   ', userKey: 'user_2' }),
      ],
      tickets: [delayReport({ sourceKey: '', userKey: 'user_1' })],
    })
    assert.equal(emptyKey.matched, 0)
    assert.equal(emptyKey.missingInStarforge, 1)
    assert.equal(emptyKey.duplicateRows, 1)
    assert.equal(emptyKey.missingInExport, 1)

    const zeroMinutes = reconcileDelayReport({
      exportRows: [delayReport({ sourceKey: 'delay_1', minutes: 0 })],
      tickets: [delayReport({ sourceKey: 'delay_1', minutes: 30 })],
    })
    assert.equal(zeroMinutes.matched, 0)
    assert.equal(zeroMinutes.missingInStarforge, 1)
    assert.equal(zeroMinutes.missingInExport, 1)

    const overMax = reconcileDelayReport({
      exportRows: [delayReport({ sourceKey: 'delay_1', minutes: 1441 })],
      tickets: [delayReport({ sourceKey: 'delay_1', minutes: 30 })],
    })
    assert.equal(overMax.matched, 0)
    assert.equal(overMax.missingInStarforge, 1)
    assert.equal(overMax.missingInExport, 1)

    const submitted = reconcileDelayReport({
      exportRows: [delayReport({ sourceKey: 'delay_1', status: 'Submitted' })],
      tickets: [delayReport({ sourceKey: 'delay_1', status: 'new' })],
    })
    assert.equal(submitted.matched, 0)
    assert.equal(submitted.missingInStarforge, 1)
    assert.equal(submitted.missingInExport, 1)
  })

  it('treats an empty user key, depot, cargo, customer, or reason, and a non-integer minutes as misses (failure path)', () => {
    const emptyUser = reconcileDelayReport({
      exportRows: [delayReport({ sourceKey: 'delay_1', userKey: '' })],
      tickets: [delayReport({ sourceKey: 'delay_1', userKey: '' })],
    })
    assert.equal(emptyUser.matched, 0)
    assert.equal(emptyUser.missingInStarforge, 1)
    assert.equal(emptyUser.missingInExport, 1)

    const emptyDepot = reconcileDelayReport({
      exportRows: [delayReport({ sourceKey: 'delay_1', depot: '   ' })],
      tickets: [delayReport({ sourceKey: 'delay_1', depot: 'BUD' })],
    })
    assert.equal(emptyDepot.matched, 0)
    assert.equal(emptyDepot.missingInStarforge, 1)
    assert.equal(emptyDepot.missingInExport, 1)

    const emptyCargo = reconcileDelayReport({
      exportRows: [delayReport({ sourceKey: 'delay_1', cargoKey: '' })],
      tickets: [delayReport({ sourceKey: 'delay_1', cargoKey: 'cargo_1' })],
    })
    assert.equal(emptyCargo.matched, 0)
    assert.equal(emptyCargo.missingInStarforge, 1)
    assert.equal(emptyCargo.missingInExport, 1)

    const emptyCustomer = reconcileDelayReport({
      exportRows: [delayReport({ sourceKey: 'delay_1', customer: '' })],
      tickets: [delayReport({ sourceKey: 'delay_1', customer: 'Acme' })],
    })
    assert.equal(emptyCustomer.matched, 0)
    assert.equal(emptyCustomer.missingInStarforge, 1)
    assert.equal(emptyCustomer.missingInExport, 1)

    const emptyReason = reconcileDelayReport({
      exportRows: [delayReport({ sourceKey: 'delay_1', reason: '   ' })],
      tickets: [delayReport({ sourceKey: 'delay_1', reason: 'traffic' })],
    })
    assert.equal(emptyReason.matched, 0)
    assert.equal(emptyReason.missingInStarforge, 1)
    assert.equal(emptyReason.missingInExport, 1)

    const nonInteger = reconcileDelayReport({
      exportRows: [delayReport({ sourceKey: 'delay_1', minutes: 30.5 })],
      tickets: [delayReport({ sourceKey: 'delay_1', minutes: 30 })],
    })
    assert.equal(nonInteger.matched, 0)
    assert.equal(nonInteger.missingInStarforge, 1)
    assert.equal(nonInteger.missingInExport, 1)
  })

  it('does not compare item requests — only delay_report fields and no bonus or write plan (success path)', () => {
    const tickets = [
      delayReport({ sourceKey: 'delay_1' }),
      delayReport({
        sourceKey: 'delay_2',
        userKey: 'user_2',
        depot: 'DEB',
        cargoKey: 'cargo_2',
        customer: 'Beta',
        minutes: 60,
        reason: 'weather',
        status: 'in_progress',
      }),
    ]
    const result = reconcileDelayReport({
      exportRows: tickets,
      tickets,
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 2)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    for (const entry of result.mismatches) {
      assert.ok('sourceKey' in entry)
      assert.ok('userKey' in entry)
      assert.ok('depot' in entry)
      assert.ok('cargoKey' in entry)
      assert.ok('customer' in entry)
      assert.ok('minutes' in entry)
      assert.ok('reportReason' in entry)
      assert.ok('status' in entry)
      assert.equal('category' in entry, false)
      assert.equal('item' in entry, false)
      assert.equal('size' in entry, false)
      assert.equal('quantity' in entry, false)
      assert.equal('vehicleKey' in entry, false)
      assert.equal('amount' in entry, false)
      assert.equal('bonus' in entry, false)
      assert.equal('writePlan' in entry, false)
    }
  })
})
