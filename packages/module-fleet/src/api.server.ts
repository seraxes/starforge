/**
 * product:fleet server door (slice 2).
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
 * When Fleet is off, door helpers return `{ ok: false, reason: 'disabled' }`
 * and do not run work. Book / approve resolve bookable via
 * loadModuleDoor('onboarding-api-server') → isOnboardingUserBookable — never
 * Onboarding’s store. Pack does not call getMailer().
 */

import 'server-only'

import type { AccessViewer } from '@/core/acl/types'
import { viewerMayAccessAdminResource } from '@/core/acl/access'
import type { CompanyHomeRow } from '@/core/company-home/types'
import { decidePackHomeSummaryAccess } from '@/core/company-home/pack-view'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { runFleetDoor, type FleetDoorResult } from './door'
import { loadFleetHomeSummaryRows } from './home-summary-store'
import {
  approveShiftInStore,
  bookShiftInStore,
  cancelShiftInStore,
  getShiftInStore,
  listCarsForPersonInStore,
  listStationsInStore,
  reassignShiftInStore,
} from './store'
import type {
  FleetCarForPerson,
  FleetMutationResult,
  FleetSettingsRecord,
  FleetShiftRecord,
  FleetStationRecord,
  FleetVehicleAccessKind,
} from './types'

export { FLEET_MODULE_ID } from './ids'
export { runFleetDoor } from './door'
export type { FleetDoorResult } from './door'
export type {
  FleetCarForPerson,
  FleetMutationResult,
  FleetSettingsRecord,
  FleetShiftRecord,
  FleetStationRecord,
  FleetVehicleAccessKind,
} from './types'

async function fleetEnabled(): Promise<boolean> {
  const settings = await getSiteSettings()
  return isCatalogModuleEnabled(settings, MODULE_IDS.fleet)
}

export type BookShiftInput = {
  date: string
  /** Empty string for own-vehicle bookings. */
  vehicleId: string
  stationId: string
  driverUserId: string
  shiftTypeKey: string
  access: FleetVehicleAccessKind
  requestedStart: string
  createdBy: string
  /** Driver self-create (refuses manager-only types; enforces 4tour ≤ 06:00). */
  isDriverCreate?: boolean
  /** Staff book-for-other skips lead time. */
  skipLeadTime?: boolean
}

/** Book a shift. Pack off → disabled. Calls Onboarding bookable via store. */
export async function bookShift(
  input: BookShiftInput,
): Promise<FleetDoorResult<FleetMutationResult>> {
  return runFleetDoor(fleetEnabled, () =>
    bookShiftInStore({
      date: input.date,
      vehicleId: input.vehicleId,
      stationId: input.stationId,
      driverUserId: input.driverUserId,
      shiftTypeKey: input.shiftTypeKey,
      access: input.access,
      requestedStart: input.requestedStart,
      createdBy: input.createdBy,
      isDriverCreate: input.isDriverCreate === true,
      skipLeadTime: input.skipLeadTime === true,
    }),
  )
}

/** Approve a pending shift → accepted. */
export async function approveShift(input: {
  shiftId: string
}): Promise<FleetDoorResult<FleetMutationResult>> {
  return runFleetDoor(fleetEnabled, () => approveShiftInStore(input))
}

/** Cancel or withdraw a shift. Support will call this later. */
export async function cancelShift(input: {
  shiftId: string
  actorUserId: string
  isStaff: boolean
}): Promise<FleetDoorResult<FleetMutationResult>> {
  return runFleetDoor(fleetEnabled, () => cancelShiftInStore(input))
}

/** Reassign an occupying shift. Support will call this later. */
export async function reassignShift(input: {
  shiftId: string
  newDriverUserId: string
}): Promise<FleetDoorResult<FleetMutationResult>> {
  return runFleetDoor(fleetEnabled, () => reassignShiftInStore(input))
}

/** Read a shift. Pack off → disabled. */
export async function getShift(input: {
  shiftId: string
}): Promise<FleetDoorResult<FleetShiftRecord | null>> {
  return runFleetDoor(fleetEnabled, () => getShiftInStore(input.shiftId))
}

/** List cars for a person (vehicle access rows). */
export async function listCarsForPerson(input: {
  userId: string
}): Promise<FleetDoorResult<FleetCarForPerson[]>> {
  return runFleetDoor(fleetEnabled, () => listCarsForPersonInStore(input.userId))
}

/** List stations. Pack off → disabled. */
export async function listStations(opts?: {
  publishedOnly?: boolean
}): Promise<FleetDoorResult<FleetStationRecord[]>> {
  return runFleetDoor(fleetEnabled, () => listStationsInStore(opts))
}

/**
 * Load Fleet settings. Empty until a later fact-map settings slice.
 * Pack off → disabled.
 */
export async function loadFleetSettings(): Promise<
  FleetDoorResult<FleetSettingsRecord | null>
> {
  return runFleetDoor(fleetEnabled, async () => null)
}

/**
 * Company home rows. Pack off or missing pack view → disabled.
 * Unfilled tomorrow / in service / rentals today.
 */
export async function getHomeSummary(
  viewer: Pick<AccessViewer, 'isAppAdmin' | 'isRegistered' | 'userId' | 'groupIds'>,
  now: Date = new Date(),
): Promise<FleetDoorResult<CompanyHomeRow[]>> {
  return runFleetDoor(
    async () => {
      if (!(await fleetEnabled())) return false
      const hasView = await viewerMayAccessAdminResource(
        viewer as AccessViewer,
        'admin.fleet',
        'view',
      ).catch(() => false)
      return decidePackHomeSummaryAccess({
        isAppAdmin: Boolean(viewer.isAppAdmin),
        hasPackView: hasView,
      })
    },
    () => loadFleetHomeSummaryRows(now),
  )
}

export { planFleetHomeSummary } from './home-summary-rules'
