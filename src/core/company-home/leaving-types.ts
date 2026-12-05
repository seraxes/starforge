/**
 * Leaving page view models. The page stores nothing; packs own the data.
 */

export type LeavingHeldItemRow = {
  label: string
  status: string
}

export type LeavingVehicleRow = {
  plate: string
  access: string
}

export type LeavingTicketRow = {
  title: string
  status: string
}

export type LeavingContractView =
  | { kind: 'none' }
  | { kind: 'status'; status: string }

export type LeavingOnboardingView = {
  statusLabel: string
  statusId: string
  inactiveStatusId: string | null
  facts: LeavingIdentityFacts
}

/** Facts needed to plan a move without clearing phone / driver code / station. */
export type LeavingIdentityFacts = {
  statusId: string
  driverCode: string
  phone: string
  stationId: string
  homeRunAllow: boolean
  homeRunFreeKm: number
  trainer: boolean
  clearquote: string
}

export type LeavingSections = {
  heldItems?: LeavingHeldItemRow[]
  vehicleAccess?: LeavingVehicleRow[]
  openTickets?: LeavingTicketRow[]
  contract?: LeavingContractView
  onboarding?: LeavingOnboardingView
}

/** Door ids Leaving loads (Inspection is not in this list). */
export const LEAVING_DOOR_IDS = [
  'resources-api',
  'fleet-api',
  'support-api',
  'documents-api-server',
  'onboarding-api-server',
] as const

export type LeavingDoorId = (typeof LEAVING_DOOR_IDS)[number]
