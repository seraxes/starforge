/**
 * product:fleet shared record types (slices 2–3).
 */

export type FleetStationContactRole = 'dispatcher' | 'supervisor'

export type FleetStationContact = {
  id: string
  stationId: string
  role: FleetStationContactRole
  name: string
  phone: string
  email: string
}

export type FleetStationRecord = {
  id: string
  shortName: string
  title: string
  address: string
  published: boolean
  sortOrder: number
  contacts: FleetStationContact[]
  createdAt: string
  updatedAt: string
}

export type FleetShiftTypeRecord = {
  id: string
  key: string
  label: string
  /** When true, a driver create refuses this type. */
  managerOnly: boolean
  enabled: boolean
  sortOrder: number
}

export type FleetVehicleStatus = 'available' | 'service' | 'unavailable'

export type FleetVehicleAccessKind = 'priority' | 'secondary'

export type FleetVehicleRecord = {
  id: string
  stationId: string
  plate: string
  make: string
  model: string
  vin: string
  releaseDate: string
  notes: string
  status: FleetVehicleStatus
  phoneLabel: string
  phoneLastFour: string
  fuelCardLabel: string
  fuelCardLastFour: string
  registrationMediaId: string
  insuranceMediaId: string
  coordinatorUserId: string
  createdAt: string
  updatedAt: string
}

export type FleetVehicleAccessRecord = {
  id: string
  vehicleId: string
  userId: string
  access: FleetVehicleAccessKind
}

export type FleetVehicleManagerRecord = {
  id: string
  vehicleId: string
  userId: string
  name: string
  phone: string
  email: string
}

/** Singleton own-vehicle row — not a fleet car. */
export type FleetOwnVehicleRecord = {
  id: string
  coordinatorUserId: string
  updatedAt: string
}

export type FleetOwnVehicleManagerRecord = {
  id: string
  userId: string
  name: string
  phone: string
  email: string
}

export type FleetShiftStatus =
  | 'pending_approval'
  | 'sent'
  | 'accepted'
  | 'accepted_changed'
  | 'accepted_changed_params'
  | 'accepted_no_tour'
  | 'awaiting_transfer'
  | 'rejected'
  | 'cancelled'
  | 'completed'

export type FleetShiftRecord = {
  id: string
  /** YYYY-MM-DD */
  date: string
  /** Empty string for own-vehicle bookings. */
  vehicleId: string
  stationId: string
  driverUserId: string
  shiftTypeKey: string
  status: FleetShiftStatus
  access: FleetVehicleAccessKind
  /** HH:MM on the start grid. */
  requestedStart: string
  /** HH:MM; empty until dispatcher confirms a different start. */
  confirmedStart: string
  createdAt: string
  updatedAt: string
  createdBy: string
}

export type FleetCarForPerson = {
  vehicleId: string
  plate: string
  stationId: string
  access: FleetVehicleAccessKind
  status: FleetVehicleStatus
}

export type FleetSettingsRecord = {
  factNames: string[]
  sources: string[]
  missingSourceBehavior: string
}

export type FleetMutationResult =
  | { ok: true; shift: FleetShiftRecord }
  | { ok: false; error: string }

/** Leave — user id + date. No status. */
export type FleetLeaveRecord = {
  id: string
  userId: string
  /** YYYY-MM-DD */
  date: string
  createdAt: string
}

export type FleetHolidayKind = 'annual' | 'once' | 'easter'

export type FleetHolidayRecord = {
  id: string
  kind: FleetHolidayKind
  /** 1–12 for annual; 0 otherwise. */
  month: number
  /** 1–31 for annual; 0 otherwise. */
  day: number
  /** YYYY-MM-DD for once; empty otherwise. */
  onceDate: string
  easterOffset: number
  label: string
  createdAt: string
}

export type FleetRentalCompanyRecord = {
  id: string
  name: string
  published: boolean
  createdAt: string
  updatedAt: string
}

export type FleetRentalRecord = {
  id: string
  vehicleId: string
  companyId: string
  /** YYYY-MM-DD */
  date: string
  label: string
  note: string
  createdAt: string
}

export type FleetHomeRunClaimStatus = 'pending' | 'approved' | 'denied'

export type FleetHomeRunClaimRecord = {
  id: string
  shiftId: string
  tookUserId: string
  returnUserId: string
  /** YYYY-MM-DD */
  returnDate: string
  leg1Km: number
  leg1FreeKm: number
  leg1Rate: number
  leg1Amount: number
  leg2Km: number
  leg2FreeKm: number
  leg2Rate: number
  leg2Amount: number
  status: FleetHomeRunClaimStatus
  createdAt: string
  updatedAt: string
}

export type FleetHomeRunClaimMutationResult =
  | { ok: true; claim: FleetHomeRunClaimRecord }
  | { ok: false; error: string }
