import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { reconcileDamage, type DamageRowKey } from './damage-reconcile'

function damage(
  overrides: Partial<DamageRowKey> & Pick<DamageRowKey, 'sourceKey'>,
): DamageRowKey {
  return {
    userKey: 'user_1',
    vehicleKey: 'vehicle_1',
    shiftKey: 'shift_1',
    date: '2026-01-15',
    amount: '120.50',
    ...overrides,
  }
}

describe('reconcileDamage', () => {
  it('refuses an empty export and reports nothing matched (failure path)', () => {
    const result = reconcileDamage({
      exportRows: [],
      tickets: [damage({ sourceKey: 'damage_1' })],
    })
    assert.equal(result.ok, false)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
    assert.deepEqual(result.mismatches, [])
  })

  it('counts one damage row with the same source, user, vehicle, shift, date, and amount as matched (success path)', () => {
    const result = reconcileDamage({
      exportRows: [
        damage({
          sourceKey: '  damage_1  ',
          userKey: '  user_1  ',
          vehicleKey: '  vehicle_1  ',
          shiftKey: '  shift_1  ',
          date: '  2026-01-15  ',
          amount: '  120.50  ',
        }),
      ],
      tickets: [damage({ sourceKey: 'damage_1' })],
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 1)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
  })

  it('treats a different amount or date as a miss on both sides (failure path)', () => {
    const amountMiss = reconcileDamage({
      exportRows: [damage({ sourceKey: 'damage_1', amount: '12' })],
      tickets: [damage({ sourceKey: 'damage_1', amount: '12.00' })],
    })
    assert.equal(amountMiss.matched, 0)
    assert.equal(amountMiss.missingInStarforge, 1)
    assert.equal(amountMiss.missingInExport, 1)

    const dateMiss = reconcileDamage({
      exportRows: [damage({ sourceKey: 'damage_1', date: '2026-01-15' })],
      tickets: [damage({ sourceKey: 'damage_1', date: '2026-01-16' })],
    })
    assert.equal(dateMiss.matched, 0)
    assert.equal(dateMiss.missingInStarforge, 1)
    assert.equal(dateMiss.missingInExport, 1)
    assert.equal(
      dateMiss.mismatches.filter((entry) => entry.side === 'export' && entry.reason === 'missing')
        .length,
      1,
    )
    assert.equal(
      dateMiss.mismatches.filter(
        (entry) => entry.side === 'starforge' && entry.reason === 'missing',
      ).length,
      1,
    )
  })

  it('reports a Starforge-only row and an export-only row as misses (failure path)', () => {
    const result = reconcileDamage({
      exportRows: [damage({ sourceKey: 'damage_export' })],
      tickets: [damage({ sourceKey: 'damage_sf' })],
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
    const first = damage({ sourceKey: 'damage_1' })
    const result = reconcileDamage({
      exportRows: [
        first,
        damage({
          sourceKey: '  damage_1  ',
          userKey: 'user_2',
          vehicleKey: 'vehicle_2',
          shiftKey: 'shift_2',
          date: '2026-02-01',
          amount: '99',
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
          entry.sourceKey === 'damage_1' &&
          entry.vehicleKey === 'vehicle_2' &&
          entry.amount === '99',
      ),
      true,
    )
  })

  it('treats an empty source key and an empty amount as misses (failure path)', () => {
    const emptyKey = reconcileDamage({
      exportRows: [
        damage({ sourceKey: '', vehicleKey: 'vehicle_1' }),
        damage({ sourceKey: '   ', vehicleKey: 'vehicle_2' }),
      ],
      tickets: [damage({ sourceKey: '', vehicleKey: 'vehicle_1' })],
    })
    assert.equal(emptyKey.matched, 0)
    assert.equal(emptyKey.missingInStarforge, 1)
    assert.equal(emptyKey.duplicateRows, 1)
    assert.equal(emptyKey.missingInExport, 1)

    const emptyAmount = reconcileDamage({
      exportRows: [damage({ sourceKey: 'damage_1', amount: '   ' })],
      tickets: [damage({ sourceKey: 'damage_1', amount: '120.50' })],
    })
    assert.equal(emptyAmount.matched, 0)
    assert.equal(emptyAmount.missingInStarforge, 1)
    assert.equal(emptyAmount.missingInExport, 1)
  })

  it('treats an empty user, vehicle, shift, or date as a miss (failure path)', () => {
    const emptyUser = reconcileDamage({
      exportRows: [damage({ sourceKey: 'damage_1', userKey: '' })],
      tickets: [damage({ sourceKey: 'damage_1', userKey: '' })],
    })
    assert.equal(emptyUser.matched, 0)
    assert.equal(emptyUser.missingInStarforge, 1)
    assert.equal(emptyUser.missingInExport, 1)

    const emptyVehicle = reconcileDamage({
      exportRows: [damage({ sourceKey: 'damage_1', vehicleKey: '' })],
      tickets: [damage({ sourceKey: 'damage_1', vehicleKey: '' })],
    })
    assert.equal(emptyVehicle.matched, 0)
    assert.equal(emptyVehicle.missingInStarforge, 1)
    assert.equal(emptyVehicle.missingInExport, 1)

    const emptyShift = reconcileDamage({
      exportRows: [damage({ sourceKey: 'damage_1', shiftKey: '  ' })],
      tickets: [damage({ sourceKey: 'damage_1', shiftKey: 'shift_1' })],
    })
    assert.equal(emptyShift.matched, 0)
    assert.equal(emptyShift.missingInStarforge, 1)
    assert.equal(emptyShift.missingInExport, 1)

    const emptyDate = reconcileDamage({
      exportRows: [damage({ sourceKey: 'damage_1', date: '' })],
      tickets: [damage({ sourceKey: 'damage_1', date: '2026-01-15' })],
    })
    assert.equal(emptyDate.matched, 0)
    assert.equal(emptyDate.missingInStarforge, 1)
    assert.equal(emptyDate.missingInExport, 1)
  })

  it('does not compare service issues — only damage fields (success path)', () => {
    const tickets = [
      damage({ sourceKey: 'damage_1' }),
      damage({
        sourceKey: 'damage_2',
        userKey: 'user_2',
        vehicleKey: 'vehicle_2',
        shiftKey: 'shift_2',
        date: '2026-03-01',
        amount: '40',
      }),
    ]
    const result = reconcileDamage({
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
      assert.ok('vehicleKey' in entry)
      assert.ok('shiftKey' in entry)
      assert.ok('date' in entry)
      assert.ok('amount' in entry)
      assert.equal('type' in entry, false)
      assert.equal('note' in entry, false)
      assert.equal('status' in entry, false)
      assert.equal('reportFile' in entry, false)
      assert.equal('photoIds' in entry, false)
    }
  })
})
