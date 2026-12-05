import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { reconcileServiceIssue, type ServiceIssueRowKey } from './service-issue-reconcile'

function issue(
  overrides: Partial<ServiceIssueRowKey> & Pick<ServiceIssueRowKey, 'sourceKey'>,
): ServiceIssueRowKey {
  return {
    vehicleKey: 'vehicle_1',
    type: 'missing_phone',
    note: 'Phone missing from cabin',
    status: 'new',
    ...overrides,
  }
}

describe('reconcileServiceIssue', () => {
  it('refuses an empty export and reports nothing matched (failure path)', () => {
    const result = reconcileServiceIssue({
      exportRows: [],
      tickets: [issue({ sourceKey: 'fault_1' })],
    })
    assert.equal(result.ok, false)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
    assert.deepEqual(result.mismatches, [])
  })

  it('counts one vehicle_fault row with the same source, vehicle, type, note, and status as matched (success path)', () => {
    const result = reconcileServiceIssue({
      exportRows: [
        issue({
          sourceKey: '  fault_1  ',
          vehicleKey: '  vehicle_1  ',
          type: '  missing_phone  ',
          note: '  Phone missing from cabin  ',
          status: '  new  ',
        }),
      ],
      tickets: [issue({ sourceKey: 'fault_1' })],
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 1)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
  })

  it('treats a different type or status as a miss on both sides (failure path)', () => {
    const typeMiss = reconcileServiceIssue({
      exportRows: [issue({ sourceKey: 'fault_1', type: 'missing_phone' })],
      tickets: [issue({ sourceKey: 'fault_1', type: 'check_engine' })],
    })
    assert.equal(typeMiss.matched, 0)
    assert.equal(typeMiss.missingInStarforge, 1)
    assert.equal(typeMiss.missingInExport, 1)

    const statusMiss = reconcileServiceIssue({
      exportRows: [issue({ sourceKey: 'fault_1', status: 'new' })],
      tickets: [issue({ sourceKey: 'fault_1', status: 'done' })],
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
    const result = reconcileServiceIssue({
      exportRows: [issue({ sourceKey: 'fault_export' })],
      tickets: [issue({ sourceKey: 'fault_sf' })],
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
    const first = issue({ sourceKey: 'fault_1' })
    const result = reconcileServiceIssue({
      exportRows: [
        first,
        issue({
          sourceKey: '  fault_1  ',
          vehicleKey: 'vehicle_2',
          type: 'accident',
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
          entry.sourceKey === 'fault_1' &&
          entry.vehicleKey === 'vehicle_2',
      ),
      true,
    )
  })

  it('treats an empty source key, an unknown type, and status submitted as misses (failure path)', () => {
    const emptyKey = reconcileServiceIssue({
      exportRows: [
        issue({ sourceKey: '', vehicleKey: 'vehicle_1' }),
        issue({ sourceKey: '   ', vehicleKey: 'vehicle_2' }),
      ],
      tickets: [issue({ sourceKey: '', vehicleKey: 'vehicle_1' })],
    })
    assert.equal(emptyKey.matched, 0)
    assert.equal(emptyKey.missingInStarforge, 1)
    assert.equal(emptyKey.duplicateRows, 1)
    assert.equal(emptyKey.missingInExport, 1)

    const unknownType = reconcileServiceIssue({
      exportRows: [issue({ sourceKey: 'fault_1', type: 'flat_tire' })],
      tickets: [issue({ sourceKey: 'fault_1', type: 'missing_phone' })],
    })
    assert.equal(unknownType.matched, 0)
    assert.equal(unknownType.missingInStarforge, 1)
    assert.equal(unknownType.missingInExport, 1)

    const submitted = reconcileServiceIssue({
      exportRows: [issue({ sourceKey: 'fault_1', status: 'submitted' })],
      tickets: [issue({ sourceKey: 'fault_1', status: 'new' })],
    })
    assert.equal(submitted.matched, 0)
    assert.equal(submitted.missingInStarforge, 1)
    assert.equal(submitted.missingInExport, 1)
  })

  it('treats an empty vehicle key or empty note as a miss (failure path)', () => {
    const emptyVehicle = reconcileServiceIssue({
      exportRows: [issue({ sourceKey: 'fault_1', vehicleKey: '' })],
      tickets: [issue({ sourceKey: 'fault_1', vehicleKey: '' })],
    })
    assert.equal(emptyVehicle.matched, 0)
    assert.equal(emptyVehicle.missingInStarforge, 1)
    assert.equal(emptyVehicle.missingInExport, 1)

    const emptyNote = reconcileServiceIssue({
      exportRows: [issue({ sourceKey: 'fault_1', note: '   ' })],
      tickets: [issue({ sourceKey: 'fault_1', note: 'Phone missing from cabin' })],
    })
    assert.equal(emptyNote.matched, 0)
    assert.equal(emptyNote.missingInStarforge, 1)
    assert.equal(emptyNote.missingInExport, 1)
  })

  it('does not compare damages — only vehicle_fault service-issue fields (success path)', () => {
    const tickets = [
      issue({ sourceKey: 'fault_1' }),
      issue({
        sourceKey: 'fault_2',
        type: 'supply_other',
        note: 'Washer fluid low',
        status: 'in_progress',
      }),
    ]
    const result = reconcileServiceIssue({
      exportRows: tickets,
      tickets,
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 2)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    for (const entry of result.mismatches) {
      assert.ok('sourceKey' in entry)
      assert.ok('vehicleKey' in entry)
      assert.ok('type' in entry)
      assert.ok('note' in entry)
      assert.ok('status' in entry)
      assert.equal('amount' in entry, false)
      assert.equal('shiftKey' in entry, false)
      assert.equal('reportFile' in entry, false)
      assert.equal('photoIds' in entry, false)
    }
  })
})
