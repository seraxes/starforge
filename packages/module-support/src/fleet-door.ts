/**
 * Support → Fleet public door.
 * Advanced must not static-import advanced — load Fleet through
 * `loadModuleDoor('fleet-api')` → getShift / cancelShift / reassignShift.
 * Does not import Fleet store or shift-rules.
 */

import 'server-only'

import type { FleetGetShiftDoorResult } from './shift-change-rules'

export type FleetCancelShiftDoorResult =
  | {
      ok: true
      value: { ok: true; shift: unknown } | { ok: false; error: string }
    }
  | { ok: false; reason: 'disabled' }

export type FleetReassignShiftDoorResult = FleetCancelShiftDoorResult

type FleetApiDoor = {
  getShift: (input: { shiftId: string }) => Promise<FleetGetShiftDoorResult>
  cancelShift: (input: {
    shiftId: string
    actorUserId: string
    isStaff: boolean
  }) => Promise<FleetCancelShiftDoorResult>
  reassignShift: (input: {
    shiftId: string
    newDriverUserId: string
  }) => Promise<FleetReassignShiftDoorResult>
}

async function loadFleetApiDoor(): Promise<FleetApiDoor | null> {
  try {
    const { loadModuleDoor } = await import('@/generated/module-registry.server')
    const door = await loadModuleDoor('fleet-api')
    if (
      !door ||
      typeof door.getShift !== 'function' ||
      typeof door.cancelShift !== 'function' ||
      typeof door.reassignShift !== 'function'
    ) {
      return null
    }
    return door as unknown as FleetApiDoor
  } catch {
    return null
  }
}

/** Pack off / missing door → disabled. Thrown call → rethrow for the caller. */
export async function getFleetShift(shiftId: string): Promise<FleetGetShiftDoorResult> {
  const door = await loadFleetApiDoor()
  if (!door) return { ok: false, reason: 'disabled' }
  return door.getShift({ shiftId })
}

export async function cancelFleetShift(input: {
  shiftId: string
  actorUserId: string
  isStaff: boolean
}): Promise<FleetCancelShiftDoorResult> {
  const door = await loadFleetApiDoor()
  if (!door) return { ok: false, reason: 'disabled' }
  return door.cancelShift(input)
}

export async function reassignFleetShift(input: {
  shiftId: string
  newDriverUserId: string
}): Promise<FleetReassignShiftDoorResult> {
  const door = await loadFleetApiDoor()
  if (!door) return { ok: false, reason: 'disabled' }
  return door.reassignShift(input)
}
