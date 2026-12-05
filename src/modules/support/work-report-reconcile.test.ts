import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { reconcileWorkReport, type WorkReportRowKey } from './work-report-reconcile'

function workReport(
  overrides: Partial<WorkReportRowKey> & Pick<WorkReportRowKey, 'sourceKey'>,
): WorkReportRowKey {
  return {
    userKey: 'user_1',
    note: 'Depot gate stuck open',
    status: 'new',
    ...overrides,
  }
}

describe('reconcileWorkReport', () => {
  it('refuses an empty export and reports nothing matched (failure path)', () => {
    const result = reconcileWorkReport({
      exportRows: [],
      tickets: [workReport({ sourceKey: 'work_1' })],
    })
    assert.equal(result.ok, false)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
    assert.deepEqual(result.mismatches, [])
  })

  it('counts one work_problem row with the same source, user, note, and status as matched (success path)', () => {
    const result = reconcileWorkReport({
      exportRows: [
        workReport({
          sourceKey: '  work_1  ',
          userKey: '  user_1  ',
          note: '  Depot gate stuck open  ',
          status: '  new  ',
        }),
      ],
      tickets: [workReport({ sourceKey: 'work_1' })],
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 1)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
  })

  it('treats a different note or status as a miss on both sides (failure path)', () => {
    const noteMiss = reconcileWorkReport({
      exportRows: [workReport({ sourceKey: 'work_1', note: 'Depot gate stuck open' })],
      tickets: [workReport({ sourceKey: 'work_1', note: 'Different obstacle' })],
    })
    assert.equal(noteMiss.matched, 0)
    assert.equal(noteMiss.missingInStarforge, 1)
    assert.equal(noteMiss.missingInExport, 1)

    const statusMiss = reconcileWorkReport({
      exportRows: [workReport({ sourceKey: 'work_1', status: 'new' })],
      tickets: [workReport({ sourceKey: 'work_1', status: 'done' })],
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

  it('reports a Starforge-only row and an export-only row as misses (failure path)', () => {
    const result = reconcileWorkReport({
      exportRows: [workReport({ sourceKey: 'work_export' })],
      tickets: [workReport({ sourceKey: 'work_sf' })],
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
    const first = workReport({ sourceKey: 'work_1' })
    const result = reconcileWorkReport({
      exportRows: [
        first,
        workReport({
          sourceKey: '  work_1  ',
          userKey: 'user_2',
          note: 'Other note',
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
          entry.sourceKey === 'work_1' &&
          entry.userKey === 'user_2' &&
          entry.note === 'Other note',
      ),
      true,
    )
  })

  it('treats an empty source key, an empty note, and status submitted as misses (failure path)', () => {
    const emptyKey = reconcileWorkReport({
      exportRows: [
        workReport({ sourceKey: '', userKey: 'user_1' }),
        workReport({ sourceKey: '   ', userKey: 'user_2' }),
      ],
      tickets: [workReport({ sourceKey: '', userKey: 'user_1' })],
    })
    assert.equal(emptyKey.matched, 0)
    assert.equal(emptyKey.missingInStarforge, 1)
    assert.equal(emptyKey.duplicateRows, 1)
    assert.equal(emptyKey.missingInExport, 1)

    const emptyNote = reconcileWorkReport({
      exportRows: [workReport({ sourceKey: 'work_1', note: '   ' })],
      tickets: [workReport({ sourceKey: 'work_1', note: 'Depot gate stuck open' })],
    })
    assert.equal(emptyNote.matched, 0)
    assert.equal(emptyNote.missingInStarforge, 1)
    assert.equal(emptyNote.missingInExport, 1)

    const submitted = reconcileWorkReport({
      exportRows: [workReport({ sourceKey: 'work_1', status: 'submitted' })],
      tickets: [workReport({ sourceKey: 'work_1', status: 'new' })],
    })
    assert.equal(submitted.matched, 0)
    assert.equal(submitted.missingInStarforge, 1)
    assert.equal(submitted.missingInExport, 1)
  })

  it('treats an empty user key as a miss (failure path)', () => {
    const emptyUser = reconcileWorkReport({
      exportRows: [workReport({ sourceKey: 'work_1', userKey: '' })],
      tickets: [workReport({ sourceKey: 'work_1', userKey: '' })],
    })
    assert.equal(emptyUser.matched, 0)
    assert.equal(emptyUser.missingInStarforge, 1)
    assert.equal(emptyUser.missingInExport, 1)
  })

  it('does not compare damages — only work_problem fields and no vehicle (success path)', () => {
    const tickets = [
      workReport({ sourceKey: 'work_1' }),
      workReport({
        sourceKey: 'work_2',
        userKey: 'user_2',
        note: 'Office wifi down',
        status: 'in_progress',
      }),
    ]
    const result = reconcileWorkReport({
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
      assert.ok('note' in entry)
      assert.ok('status' in entry)
      assert.equal('vehicleKey' in entry, false)
      assert.equal('amount' in entry, false)
      assert.equal('shiftKey' in entry, false)
      assert.equal('type' in entry, false)
      assert.equal('photoIds' in entry, false)
    }
  })
})
