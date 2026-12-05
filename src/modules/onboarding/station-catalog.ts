/**
 * Station picker catalog: Fleet when that door is on, Onboarding depots while off.
 * Pure choice helper takes a Fleet door result + depot rows (no database).
 * Onboarding stores a station id on identity facts; Fleet owns the station row.
 */

import { depotsAsStationCatalog } from './event-type-settings-rules'
import type { OnboardingStationRecord } from './types'

/** Minimal Fleet station fields the picker needs (from `@/modules/fleet/api.server`). */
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
 * Choose the picker list.
 * - Fleet `{ ok: false, reason: 'disabled' }` → depot catalog (`{ id, label }` short name).
 * - Fleet `{ ok: true, value }` → published stations only, sorted by `sortOrder`.
 *   Label is shortName, then title, then id. Depot rows are never appended.
 */
export function resolveOnboardingStationCatalog(input: {
  fleetDoor: FleetStationsDoorResult
  depots: Array<{ id: string; name: string }>
}): OnboardingStationRecord[] {
  if (!input.fleetDoor.ok) {
    return depotsAsStationCatalog(input.depots)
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
 * Load the picker list through injectable doors (unit tests pass fakes; no DB).
 * A thrown Fleet call is logged and returns `[]` — no depot fallback.
 */
export async function loadOnboardingStationCatalog(deps: {
  listFleetStations: () => Promise<FleetStationsDoorResult>
  listDepots: () => Promise<Array<{ id: string; name: string }>>
}): Promise<OnboardingStationRecord[]> {
  let fleetDoor: FleetStationsDoorResult
  try {
    fleetDoor = await deps.listFleetStations()
  } catch (error) {
    console.error('[onboarding] listFleetStations failed', error)
    return []
  }

  if (!fleetDoor.ok) {
    const depots = await deps.listDepots()
    return resolveOnboardingStationCatalog({ fleetDoor, depots })
  }

  return resolveOnboardingStationCatalog({ fleetDoor, depots: [] })
}
