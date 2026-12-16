import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { reconcileItemRequest, type ItemRequestRowKey } from './item-request-reconcile'

function itemRequest(
  overrides: Partial<ItemRequestRowKey> & Pick<ItemRequestRowKey, 'sourceKey'>,
): ItemRequestRowKey {
  return {
    userKey: 'user_1',
    category: 'clothing',
    item: 'polo',
    size: 'L',
    quantity: 1,
    status: 'new',
    ...overrides,
  }
}

describe('reconcileItemRequest', () => {
  it('refuses an empty export and reports nothing matched (failure path)', () => {
    const result = reconcileItemRequest({
      exportRows: [],
      tickets: [itemRequest({ sourceKey: 'wear_1' })],
    })
    assert.equal(result.ok, false)
    assert.equal(result.matched, 0)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
    assert.deepEqual(result.mismatches, [])
  })

  it('counts one workwear row with the same source, user, category, item, size, quantity, and status as matched (success path)', () => {
    const result = reconcileItemRequest({
      exportRows: [
        itemRequest({
          sourceKey: '  wear_1  ',
          userKey: '  user_1  ',
          category: '  clothing  ',
          item: '  polo  ',
          size: '  L  ',
          quantity: 1,
          status: '  new  ',
        }),
      ],
      tickets: [itemRequest({ sourceKey: 'wear_1' })],
    })
    assert.equal(result.ok, true)
    assert.equal(result.matched, 1)
    assert.equal(result.missingInStarforge, 0)
    assert.equal(result.missingInExport, 0)
    assert.equal(result.duplicateRows, 0)
  })

  it('treats a different size or quantity as a miss on both sides (failure path)', () => {
    const sizeMiss = reconcileItemRequest({
      exportRows: [itemRequest({ sourceKey: 'wear_1', size: 'L' })],
      tickets: [itemRequest({ sourceKey: 'wear_1', size: 'XL' })],
    })
    assert.equal(sizeMiss.matched, 0)
    assert.equal(sizeMiss.missingInStarforge, 1)
    assert.equal(sizeMiss.missingInExport, 1)

    const quantityMiss = reconcileItemRequest({
      exportRows: [itemRequest({ sourceKey: 'wear_1', quantity: 1 })],
      tickets: [itemRequest({ sourceKey: 'wear_1', quantity: 2 })],
    })
    assert.equal(quantityMiss.matched, 0)
    assert.equal(quantityMiss.missingInStarforge, 1)
    assert.equal(quantityMiss.missingInExport, 1)
    assert.equal(
      quantityMiss.mismatches.filter(
        (entry) => entry.side === 'export' && entry.reason === 'missing',
      ).length,
      1,
    )
    assert.equal(
      quantityMiss.mismatches.filter(
        (entry) => entry.side === 'starforge' && entry.reason === 'missing',
      ).length,
      1,
    )
  })

  it('reports a Starforge-only row and an export-only row as misses (failure path)', () => {
    const result = reconcileItemRequest({
      exportRows: [itemRequest({ sourceKey: 'wear_export' })],
      tickets: [itemRequest({ sourceKey: 'wear_sf' })],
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
    const first = itemRequest({ sourceKey: 'wear_1' })
    const result = reconcileItemRequest({
      exportRows: [
        first,
        itemRequest({
          sourceKey: '  wear_1  ',
          userKey: 'user_2',
          category: 'equipment',
          item: 'vest',
          size: 'M',
          quantity: 2,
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
          entry.sourceKey === 'wear_1' &&
          entry.userKey === 'user_2' &&
          entry.item === 'vest',
      ),
      true,
    )
  })

  it('treats an empty source key, a quantity of 0, and status Requested as misses (failure path)', () => {
    const emptyKey = reconcileItemRequest({
      exportRows: [
        itemRequest({ sourceKey: '', userKey: 'user_1' }),
        itemRequest({ sourceKey: '   ', userKey: 'user_2' }),
      ],
      tickets: [itemRequest({ sourceKey: '', userKey: 'user_1' })],
    })
    assert.equal(emptyKey.matched, 0)
    assert.equal(emptyKey.missingInStarforge, 1)
    assert.equal(emptyKey.duplicateRows, 1)
    assert.equal(emptyKey.missingInExport, 1)

    const zeroQty = reconcileItemRequest({
      exportRows: [itemRequest({ sourceKey: 'wear_1', quantity: 0 })],
      tickets: [itemRequest({ sourceKey: 'wear_1', quantity: 1 })],
    })
    assert.equal(zeroQty.matched, 0)
    assert.equal(zeroQty.missingInStarforge, 1)
    assert.equal(zeroQty.missingInExport, 1)

    const requested = reconcileItemRequest({
      exportRows: [itemRequest({ sourceKey: 'wear_1', status: 'Requested' })],
      tickets: [itemRequest({ sourceKey: 'wear_1', status: 'new' })],
    })
    assert.equal(requested.matched, 0)
    assert.equal(requested.missingInStarforge, 1)
    assert.equal(requested.missingInExport, 1)
  })

  it('treats an empty user key, item, or size, a bad category, and a non-integer quantity as misses (failure path)', () => {
    const emptyUser = reconcileItemRequest({
      exportRows: [itemRequest({ sourceKey: 'wear_1', userKey: '' })],
      tickets: [itemRequest({ sourceKey: 'wear_1', userKey: '' })],
    })
    assert.equal(emptyUser.matched, 0)
    assert.equal(emptyUser.missingInStarforge, 1)
    assert.equal(emptyUser.missingInExport, 1)

    const emptyItem = reconcileItemRequest({
      exportRows: [itemRequest({ sourceKey: 'wear_1', item: '   ' })],
      tickets: [itemRequest({ sourceKey: 'wear_1', item: 'polo' })],
    })
    assert.equal(emptyItem.matched, 0)
    assert.equal(emptyItem.missingInStarforge, 1)
    assert.equal(emptyItem.missingInExport, 1)

    const emptySize = reconcileItemRequest({
      exportRows: [itemRequest({ sourceKey: 'wear_1', size: '' })],
      tickets: [itemRequest({ sourceKey: 'wear_1', size: 'L' })],
    })
    assert.equal(emptySize.matched, 0)
    assert.equal(emptySize.missingInStarforge, 1)
    assert.equal(emptySize.missingInExport, 1)

    const badCategory = reconcileItemRequest({
      exportRows: [itemRequest({ sourceKey: 'wear_1', category: 'accessory' })],
      tickets: [itemRequest({ sourceKey: 'wear_1', category: 'clothing' })],
    })
    assert.equal(badCategory.matched, 0)
    assert.equal(badCategory.missingInStarforge, 1)
    assert.equal(badCategory.missingInExport, 1)

    const nonInteger = reconcileItemRequest({
      exportRows: [itemRequest({ sourceKey: 'wear_1', quantity: 1.5 })],
      tickets: [itemRequest({ sourceKey: 'wear_1', quantity: 1 })],
    })
    assert.equal(nonInteger.matched, 0)
    assert.equal(nonInteger.missingInStarforge, 1)
    assert.equal(nonInteger.missingInExport, 1)
  })

  it('does not compare work reports — only workwear fields and no stock write (success path)', () => {
    const tickets = [
      itemRequest({ sourceKey: 'wear_1' }),
      itemRequest({
        sourceKey: 'wear_2',
        userKey: 'user_2',
        category: 'equipment',
        item: 'vest',
        size: 'M',
        quantity: 2,
        status: 'in_progress',
      }),
    ]
    const result = reconcileItemRequest({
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
      assert.ok('category' in entry)
      assert.ok('item' in entry)
      assert.ok('size' in entry)
      assert.ok('quantity' in entry)
      assert.ok('status' in entry)
      assert.equal('note' in entry, false)
      assert.equal('vehicleKey' in entry, false)
      assert.equal('amount' in entry, false)
      assert.equal('shiftKey' in entry, false)
      assert.equal('stockQty' in entry, false)
      assert.equal('writePlan' in entry, false)
    }
  })
})
