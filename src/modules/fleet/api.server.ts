/**
 * Host shim — server door lives in `@seraxes/module-fleet`.
 *
 *   import {
 *     FLEET_MODULE_ID,
 *     runFleetDoor,
 *     bookShift,
 *     approveShift,
 *     cancelShift,
 *     reassignShift,
 *     getShift,
 *     listCarsForPerson,
 *     listStations,
 *     loadFleetSettings,
 *   } from '@/modules/fleet/api.server'
 *
 * Other packs must call this path only — not the package store or schema.
 */

import 'server-only'

export {
  FLEET_MODULE_ID,
  runFleetDoor,
  bookShift,
  approveShift,
  cancelShift,
  reassignShift,
  getShift,
  listCarsForPerson,
  listStations,
  loadFleetSettings,
  getHomeSummary,
  planFleetHomeSummary,
} from '@seraxes/module-fleet/api.server'
export type {
  FleetDoorResult,
  FleetCarForPerson,
  FleetMutationResult,
  FleetSettingsRecord,
  FleetShiftRecord,
  FleetStationRecord,
  FleetVehicleAccessKind,
  BookShiftInput,
} from '@seraxes/module-fleet/api.server'
