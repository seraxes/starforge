import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  loadResourceDepotList,
  resolveResourceDepotList,
} from './depot-catalog'
import { validateDepotFields } from './depot-rules'
import { runResourcesDoor } from './door'
import { planCreateItem, planUpdateItem } from './item-rules'
import {
  filterItemsHeldByUser,
  planIssueToUser,
  planMarkLost,
  planReturnFromUser,
  planTransferToUser,
} from './movement-rules'
import { planDeleteType, validateTypeFields } from './type-rules'
import type { ResourceItemRecord } from './types'

function item(partial: Partial<ResourceItemRecord> & Pick<ResourceItemRecord, 'id' | 'status'>): ResourceItemRecord {
  const now = new Date('2026-01-01T00:00:00.000Z')
  return {
    typeId: 'rtype_1',
    label: 'Scanner 14',
    note: '',
    holderKind: '',
    holderId: '',
    createdAt: now,
    updatedAt: now,
    ...partial,
  }
}

describe('runResourcesDoor (off door)', () => {
  it('returns disabled for listHeldBy / getHomeSummary stubs and does not run work (failure path)', async () => {
    let called = 0
    const held = await runResourcesDoor(false, () => {
      called += 1
      return []
    })
    const home = await runResourcesDoor(false, () => {
      called += 1
      return []
    })
    assert.deepEqual(held, { ok: false, reason: 'disabled' })
    assert.deepEqual(home, { ok: false, reason: 'disabled' })
    assert.equal(called, 0)
  })

  it('runs work when Resources is on (success path)', async () => {
    let called = 0
    const result = await runResourcesDoor(true, async () => {
      called += 1
      return []
    })
    assert.equal(called, 1)
    assert.deepEqual(result, {
      ok: true,
      value: [],
    })
  })
})

describe('resource type catalog', () => {
  it('accepts a new type with a label and a unique key (success path)', () => {
    const ok = validateTypeFields(
      {
        label: 'Scanner',
        key: 'scanner',
        tracking: 'individual',
      },
      undefined,
      ['phone'],
    )
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.values.label, 'Scanner')
    assert.equal(ok.values.key, 'scanner')
    assert.equal(ok.values.tracking, 'individual')
    assert.deepEqual(ok.values.sizeOptions, [])
  })

  it('refuses an empty type label (failure path)', () => {
    const refused = validateTypeFields({ label: '   ', key: 'scanner' }, undefined, [])
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /label/i)
  })

  it('refuses a duplicate type key (failure path)', () => {
    const refused = validateTypeFields(
      { label: 'Another phone', key: 'phone' },
      undefined,
      ['phone'],
    )
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /already in use/i)
  })

  it('refuses tracking outside individual or counted (failure path)', () => {
    const refused = validateTypeFields(
      { label: 'Kit', key: 'kit', tracking: 'batch' },
      undefined,
      [],
    )
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /individual or counted/i)
  })

  it('refuses delete when the item count is above zero, and allows when it is zero', () => {
    const blocked = planDeleteType({ itemCount: 2 })
    assert.equal(blocked.ok, false)
    if (blocked.ok) return
    assert.equal(blocked.kept, true)

    const allowed = planDeleteType({ itemCount: 0 })
    assert.equal(allowed.ok, true)
  })
})

describe('resource item create', () => {
  const enabledType = { id: 'rtype_1', enabled: true, tracking: 'individual' as const }

  it('creates in_stock with an empty holder (success path)', () => {
    const ok = planCreateItem({
      fields: { typeId: 'rtype_1', label: 'Scanner 14', note: '' },
      type: enabledType,
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.values.status, 'in_stock')
    assert.equal(ok.values.holderKind, '')
    assert.equal(ok.values.holderId, '')
  })

  it('refuses a create that includes a holder (failure path)', () => {
    const refused = planCreateItem({
      fields: {
        typeId: 'rtype_1',
        label: 'Scanner 14',
        holderKind: 'user',
        holderId: 'u1',
      },
      type: enabledType,
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /holder/i)
  })

  it('refuses an empty item label, unknown type, and disabled type', () => {
    const emptyLabel = planCreateItem({
      fields: { typeId: 'rtype_1', label: '  ' },
      type: enabledType,
    })
    assert.equal(emptyLabel.ok, false)

    const unknown = planCreateItem({
      fields: { typeId: 'missing', label: 'Scanner' },
      type: null,
    })
    assert.equal(unknown.ok, false)

    const disabled = planCreateItem({
      fields: { typeId: 'rtype_1', label: 'Scanner' },
      type: { id: 'rtype_1', enabled: false, tracking: 'individual' },
    })
    assert.equal(disabled.ok, false)
  })
})

describe('resource depot keys', () => {
  it('refuses an empty depot label and a duplicate key', () => {
    const empty = validateDepotFields({ label: '  ', key: 'north' }, undefined, [])
    assert.equal(empty.ok, false)

    const dup = validateDepotFields(
      { label: 'North', key: 'north' },
      undefined,
      ['north'],
    )
    assert.equal(dup.ok, false)
    if (dup.ok) return
    assert.match(dup.error, /already in use/i)
  })
})

describe('resource item label/note edit (no assignment)', () => {
  it('keeps label/note and refuses moving status to assigned (failure path)', () => {
    const ok = planUpdateItem(
      { label: 'Scanner 15', note: 'desk' },
      { label: 'Scanner 14', note: '', status: 'in_stock' },
    )
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.values.label, 'Scanner 15')
    assert.equal(ok.values.note, 'desk')
    assert.equal(ok.values.status, 'in_stock')

    const refused = planUpdateItem(
      { label: 'Scanner 14', status: 'assigned' },
      { label: 'Scanner 14', note: '', status: 'in_stock' },
    )
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /issue/i)
  })
})

describe('issue / return / lost / transfer (R2)', () => {
  const individual = { id: 'rtype_1', tracking: 'individual' as const }
  const counted = { id: 'rtype_c', tracking: 'counted' as const }
  const actor = 'staff_1'
  const inStock = item({ id: 'ritem_1', status: 'in_stock' })
  const assigned = item({
    id: 'ritem_1',
    status: 'assigned',
    holderKind: 'user',
    holderId: 'user_a',
  })

  it('issues an in_stock item to a user and writes one issue movement (success path)', () => {
    const ok = planIssueToUser({
      item: inStock,
      type: individual,
      holderUserId: 'user_a',
      actorUserId: actor,
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.itemPatch.status, 'assigned')
    assert.equal(ok.itemPatch.holderKind, 'user')
    assert.equal(ok.itemPatch.holderId, 'user_a')
    assert.equal(ok.movements.length, 1)
    assert.equal(ok.movements[0]?.kind, 'issue')
    assert.equal(ok.movements[0]?.documentLinkId, '')
    assert.equal(ok.movements[0]?.quantity, 1)
  })

  it('refuses a second issue of an assigned item and writes no movement (failure path)', () => {
    const refused = planIssueToUser({
      item: assigned,
      type: individual,
      holderUserId: 'user_b',
      actorUserId: actor,
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /already assigned/i)
  })

  it('returns an assigned item, clears the holder, and writes one return movement (success path)', () => {
    const ok = planReturnFromUser({
      item: assigned,
      type: individual,
      actorUserId: actor,
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.itemPatch.status, 'in_stock')
    assert.equal(ok.itemPatch.holderKind, '')
    assert.equal(ok.itemPatch.holderId, '')
    assert.equal(ok.movements.length, 1)
    assert.equal(ok.movements[0]?.kind, 'return')
    assert.equal(ok.movements[0]?.holderId, 'user_a')
  })

  it('refuses return of an in_stock item (failure path)', () => {
    const refused = planReturnFromUser({
      item: inStock,
      type: individual,
      actorUserId: actor,
    })
    assert.equal(refused.ok, false)
  })

  it('transfers to another person with return then issue; failed second step writes neither', () => {
    const ok = planTransferToUser({
      item: assigned,
      type: individual,
      toUserId: 'user_b',
      actorUserId: actor,
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.movements.length, 2)
    assert.equal(ok.movements[0]?.kind, 'return')
    assert.equal(ok.movements[1]?.kind, 'issue')
    assert.equal(ok.itemPatch.holderId, 'user_b')

    const failed = planTransferToUser({
      item: assigned,
      type: individual,
      toUserId: '   ',
      actorUserId: actor,
    })
    assert.equal(failed.ok, false)
    if (failed.ok) return
    // No movements when the plan fails — callers must not write on !ok.
    assert.equal('movements' in failed, false)
  })

  it('refuses a counted type (failure path)', () => {
    const refused = planIssueToUser({
      item: inStock,
      type: counted,
      holderUserId: 'user_a',
      actorUserId: actor,
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /counted/i)
  })

  it('marks lost while keeping the holder and writes one lost movement (success path)', () => {
    const ok = planMarkLost({
      item: assigned,
      type: individual,
      actorUserId: actor,
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.itemPatch.status, 'lost')
    assert.equal(ok.itemPatch.holderId, 'user_a')
    assert.equal(ok.movements.length, 1)
    assert.equal(ok.movements[0]?.kind, 'lost')

    const issueLost = planIssueToUser({
      item: item({
        id: 'ritem_1',
        status: 'lost',
        holderKind: 'user',
        holderId: 'user_a',
      }),
      type: individual,
      holderUserId: 'user_b',
      actorUserId: actor,
    })
    assert.equal(issueLost.ok, false)

    const returnLost = planReturnFromUser({
      item: item({
        id: 'ritem_1',
        status: 'lost',
        holderKind: 'user',
        holderId: 'user_a',
      }),
      type: individual,
      actorUserId: actor,
    })
    assert.equal(returnLost.ok, false)
  })

  it('refuses vehicle / depot / empty user holders (failure path)', () => {
    const empty = planIssueToUser({
      item: inStock,
      type: individual,
      holderUserId: '',
      actorUserId: actor,
    })
    assert.equal(empty.ok, false)

    const vehicleHeld = planReturnFromUser({
      item: item({
        id: 'ritem_1',
        status: 'assigned',
        holderKind: 'vehicle',
        holderId: 'veh_1',
      }),
      type: individual,
      actorUserId: actor,
    })
    assert.equal(vehicleHeld.ok, false)
  })
})

describe('listHeldBy filter (R2)', () => {
  const now = new Date('2026-01-01T00:00:00.000Z')
  const rows: ResourceItemRecord[] = [
    item({
      id: 'mine_assigned',
      status: 'assigned',
      holderKind: 'user',
      holderId: 'user_a',
      createdAt: now,
      updatedAt: now,
    }),
    item({
      id: 'mine_lost',
      status: 'lost',
      holderKind: 'user',
      holderId: 'user_a',
      createdAt: now,
      updatedAt: now,
    }),
    item({
      id: 'other_user',
      status: 'assigned',
      holderKind: 'user',
      holderId: 'user_b',
      createdAt: now,
      updatedAt: now,
    }),
    item({
      id: 'in_stock_row',
      status: 'in_stock',
      holderKind: '',
      holderId: '',
      createdAt: now,
      updatedAt: now,
    }),
  ]

  it('returns assigned and lost for the user, hides another user and in_stock', () => {
    const held = filterItemsHeldByUser(rows, { holderKind: 'user', holderId: 'user_a' })
    assert.deepEqual(
      held.map((row) => row.id).sort(),
      ['mine_assigned', 'mine_lost'],
    )
  })

  it('returns an empty list for an empty user id (failure path)', () => {
    assert.deepEqual(filterItemsHeldByUser(rows, { holderKind: 'user', holderId: '' }), [])
  })
})

describe('resource depot list (Fleet vs keys)', () => {
  function station(partial: {
    id: string
    shortName?: string
    title?: string
    published?: boolean
    sortOrder?: number
  }) {
    return {
      id: partial.id,
      shortName: partial.shortName ?? '',
      title: partial.title ?? '',
      published: partial.published ?? true,
      sortOrder: partial.sortOrder ?? 0,
    }
  }

  it('Fleet on: a published station is listed and a Resources-only key is not', () => {
    const rows = resolveResourceDepotList({
      fleetDoor: {
        ok: true,
        value: [
          station({ id: 'fleet_1', shortName: 'BUD', title: 'Budapest', published: true }),
          station({ id: 'fleet_off', shortName: 'DEB', published: false }),
        ],
      },
      depots: [{ id: 'depot_only', key: 'depot_only', label: 'Depot Only' }],
    })
    assert.deepEqual(rows, [{ id: 'fleet_1', label: 'BUD' }])
  })

  it('Fleet on with an empty station list stays empty and does not add a depot key', () => {
    const rows = resolveResourceDepotList({
      fleetDoor: { ok: true, value: [] },
      depots: [{ id: 'depot_only', key: 'depot_only', label: 'Depot Only' }],
    })
    assert.deepEqual(rows, [])
  })

  it('Fleet disabled: the Resources key list loads', () => {
    const rows = resolveResourceDepotList({
      fleetDoor: { ok: false, reason: 'disabled' },
      depots: [
        { id: 'depot_1', key: 'north', label: 'North' },
        { id: 'depot_2', key: 'south', label: '  ' },
      ],
    })
    assert.deepEqual(rows, [
      { id: 'depot_1', label: 'North' },
      { id: 'depot_2', label: 'south' },
    ])
  })

  it('a thrown Fleet call returns an empty list and does not load depot keys', async () => {
    let depotCalls = 0
    const result = await loadResourceDepotList({
      listFleetStations: async () => {
        throw new Error('fleet down')
      },
      listDepots: async () => {
        depotCalls += 1
        return [{ id: 'depot_only', key: 'depot_only', label: 'Depot Only' }]
      },
    })
    assert.deepEqual(result, [])
    assert.equal(depotCalls, 0)
  })
})
