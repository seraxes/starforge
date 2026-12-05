/**
 * Resources → Fleet public door.
 * Advanced must not static-import advanced — load Fleet through
 * `loadModuleDoor('fleet-api')` → listStations on `@/modules/fleet/api.server`.
 * Does not import Fleet store or schema.
 */

import 'server-only'

import type { FleetStationsDoorResult } from './depot-catalog'

type FleetApiDoor = {
  listStations: (opts?: {
    publishedOnly?: boolean
  }) => Promise<FleetStationsDoorResult>
}

async function loadFleetApiDoor(): Promise<FleetApiDoor | null> {
  try {
    const { loadModuleDoor } = await import('@/generated/module-registry.server')
    const door = await loadModuleDoor('fleet-api')
    if (!door || typeof door.listStations !== 'function') {
      return null
    }
    return door as unknown as FleetApiDoor
  } catch {
    return null
  }
}

/**
 * Published Fleet stations. Missing / disabled door → `{ ok: false, reason: 'disabled' }`.
 * Thrown call rethrows for the catalog loader to log and return [].
 */
export async function listFleetPublishedStations(): Promise<FleetStationsDoorResult> {
  const door = await loadFleetApiDoor()
  if (!door) return { ok: false, reason: 'disabled' }
  return door.listStations({ publishedOnly: true })
}
