import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  loadOnboardingStationCatalog,
  resolveOnboardingStationCatalog,
  type FleetStationCatalogRow,
} from './station-catalog'

function station(
  partial: Partial<FleetStationCatalogRow> & Pick<FleetStationCatalogRow, 'id'>,
): FleetStationCatalogRow {
  return {
    shortName: '',
    title: '',
    published: true,
    sortOrder: 0,
    ...partial,
  }
}

describe('resolveOnboardingStationCatalog', () => {
  it('Fleet on: a published Fleet station is listed and an Onboarding-only depot is not', () => {
    const result = resolveOnboardingStationCatalog({
      fleetDoor: {
        ok: true,
        value: [
          station({
            id: 'fleet_north',
            shortName: 'N',
            title: 'North Hub',
            published: true,
            sortOrder: 2,
          }),
          station({
            id: 'fleet_south',
            shortName: '',
            title: 'South Hub',
            published: true,
            sortOrder: 1,
          }),
        ],
      },
      depots: [{ id: 'depot_only', name: 'Depot Only' }],
    })

    assert.deepEqual(result, [
      { id: 'fleet_south', label: 'South Hub' },
      { id: 'fleet_north', label: 'N' },
    ])
  })

  it('Fleet on with an empty station list stays empty and does not add a depot', () => {
    const result = resolveOnboardingStationCatalog({
      fleetDoor: { ok: true, value: [] },
      depots: [{ id: 'depot_only', name: 'Depot Only' }],
    })
    assert.deepEqual(result, [])
  })

  it('drops an unpublished Fleet station', () => {
    const result = resolveOnboardingStationCatalog({
      fleetDoor: {
        ok: true,
        value: [
          station({
            id: 'pub',
            shortName: 'Pub',
            published: true,
            sortOrder: 1,
          }),
          station({
            id: 'draft',
            shortName: 'Draft',
            published: false,
            sortOrder: 0,
          }),
        ],
      },
      depots: [],
    })
    assert.deepEqual(result, [{ id: 'pub', label: 'Pub' }])
  })

  it('Fleet disabled: depot list loads; a missing depot list is empty', () => {
    assert.deepEqual(
      resolveOnboardingStationCatalog({
        fleetDoor: { ok: false, reason: 'disabled' },
        depots: [
          { id: 'depot_1', name: 'North' },
          { id: 'depot_2', name: '  ' },
        ],
      }),
      [
        { id: 'depot_1', label: 'North' },
        { id: 'depot_2', label: 'depot_2' },
      ],
    )

    assert.deepEqual(
      resolveOnboardingStationCatalog({
        fleetDoor: { ok: false, reason: 'disabled' },
        depots: [],
      }),
      [],
    )
  })

  it('uses id when shortName and title are blank', () => {
    const result = resolveOnboardingStationCatalog({
      fleetDoor: {
        ok: true,
        value: [station({ id: 'fleet_bare', shortName: '  ', title: '', published: true })],
      },
      depots: [],
    })
    assert.deepEqual(result, [{ id: 'fleet_bare', label: 'fleet_bare' }])
  })
})

describe('loadOnboardingStationCatalog', () => {
  it('a thrown Fleet call returns an empty list and does not load depots', async () => {
    let depotCalls = 0
    const result = await loadOnboardingStationCatalog({
      listFleetStations: async () => {
        throw new Error('fleet door exploded')
      },
      listDepots: async () => {
        depotCalls += 1
        return [{ id: 'depot_only', name: 'Depot Only' }]
      },
    })
    assert.deepEqual(result, [])
    assert.equal(depotCalls, 0)
  })

  it('Fleet disabled loads depots through the resolve path', async () => {
    const result = await loadOnboardingStationCatalog({
      listFleetStations: async () => ({ ok: false, reason: 'disabled' }),
      listDepots: async () => [{ id: 'depot_1', name: 'North' }],
    })
    assert.deepEqual(result, [{ id: 'depot_1', label: 'North' }])
  })

  it('Fleet on does not call listDepots', async () => {
    let depotCalls = 0
    const result = await loadOnboardingStationCatalog({
      listFleetStations: async () => ({
        ok: true,
        value: [station({ id: 'fleet_1', shortName: 'A', published: true, sortOrder: 0 })],
      }),
      listDepots: async () => {
        depotCalls += 1
        return [{ id: 'depot_only', name: 'Depot Only' }]
      },
    })
    assert.deepEqual(result, [{ id: 'fleet_1', label: 'A' }])
    assert.equal(depotCalls, 0)
  })
})
