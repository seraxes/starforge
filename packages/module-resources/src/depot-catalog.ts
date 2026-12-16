/**
 * Depot list: Fleet published stations when that door is on, Resources keys while off.
 * Pure choice helper takes a Fleet door result + depot rows (no database).
 */

import type { ResourceDepotListRow } from './types'

/** Minimal Fleet station fields the depot list needs. */
export type FleetStationCatalogRow = {
  id: string
  shortName: string
  title: string
  published: boolean
  sortOrder: number
}

export type FleetStationsDoorResult =
  | { ok: true; value: FleetStationCatalogRow[] }
  | { ok: false; reason: 'disabled' }

function fleetStationLabel(row: FleetStationCatalogRow): string {
  const shortName = row.shortName.trim()
  if (shortName) return shortName
  const title = row.title.trim()
  if (title) return title
  return row.id
}

/**
 * Choose the depot list.
 * - Fleet `{ ok: false, reason: 'disabled' }` → Resources depot key list.
 * - Fleet `{ ok: true, value }` → published stations only as `{ id, label }`.
 *   Label is shortName, then title, then id. Depot keys are never appended,
 *   even when the station list is empty.
 */
export function resolveResourceDepotList(input: {
  fleetDoor: FleetStationsDoorResult
  depots: Array<{ id: string; key: string; label: string }>
}): ResourceDepotListRow[] {
  if (!input.fleetDoor.ok) {
    return input.depots.map((row) => ({
      id: row.id,
      label: row.label.trim() || row.key.trim() || row.id,
    }))
  }

  return input.fleetDoor.value
    .filter((row) => row.published === true)
    .slice()
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder
      return fleetStationLabel(a).localeCompare(fleetStationLabel(b))
    })
    .map((row) => ({
      id: row.id,
      label: fleetStationLabel(row),
    }))
}

/**
 * Load the depot list through injectable doors (unit tests pass fakes; no DB).
 * A thrown Fleet call is logged and returns `[]` — no depot-key fallback.
 */
export async function loadResourceDepotList(deps: {
  listFleetStations: () => Promise<FleetStationsDoorResult>
  listDepots: () => Promise<Array<{ id: string; key: string; label: string }>>
}): Promise<ResourceDepotListRow[]> {
  let fleetDoor: FleetStationsDoorResult
  try {
    fleetDoor = await deps.listFleetStations()
  } catch (error) {
    console.error('[resources] listFleetStations failed', error)
    return []
  }

  if (!fleetDoor.ok) {
    const depots = await deps.listDepots()
    return resolveResourceDepotList({ fleetDoor, depots })
  }

  return resolveResourceDepotList({ fleetDoor, depots: [] })
}
