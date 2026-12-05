/**
 * product:fleet pure shift booking rules (slice 2).
 * Store and in-memory bag call these. Unit tests inject `today` — no clock needed.
 */

import type {
  FleetShiftRecord,
  FleetShiftStatus,
  FleetShiftTypeRecord,
  FleetVehicleAccessKind,
} from './types'

/** Statuses that hold the car and the driver for that day. */
export const OCCUPYING_SHIFT_STATUSES: ReadonlySet<FleetShiftStatus> = new Set([
  'sent',
  'accepted',
  'accepted_changed',
  'accepted_changed_params',
  'accepted_no_tour',
  'awaiting_transfer',
])

export const ALL_SHIFT_STATUSES: ReadonlyArray<FleetShiftStatus> = [
  'pending_approval',
  'sent',
  'accepted',
  'accepted_changed',
  'accepted_changed_params',
  'accepted_no_tour',
  'awaiting_transfer',
  'rejected',
  'cancelled',
  'completed',
]

export const PRIORITY_HORIZON_DAYS = 60
export const SECONDARY_HORIZON_DAYS = 30
export const LEAD_TIME_HOURS = 12
export const CANCEL_LOCK_DAYS = 14

export const START_GRID_MIN = 4 * 60 // 04:00
export const START_GRID_MAX = 9 * 60 // 09:00
export const START_GRID_STEP = 15
/** Driver-created 4tour allowed only through 06:00 inclusive. */
export const FOUR_TOUR_DRIVER_MAX_MINUTES = 6 * 60

export function isFleetShiftStatus(raw: string): raw is FleetShiftStatus {
  return (ALL_SHIFT_STATUSES as readonly string[]).includes(raw)
}

export function isOccupyingStatus(status: FleetShiftStatus): boolean {
  return OCCUPYING_SHIFT_STATUSES.has(status)
}

/** pending_approval holds the slot; occupying statuses also hold it. */
export function holdsVehicleSlot(status: FleetShiftStatus): boolean {
  return status === 'pending_approval' || isOccupyingStatus(status)
}

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

/** Parse HH:MM to minutes from midnight. Invalid → null. */
export function parseStartMinutes(raw: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(asTrimmed(raw))
  if (!m) return null
  const hours = Number(m[1])
  const mins = Number(m[2])
  if (!Number.isInteger(hours) || !Number.isInteger(mins)) return null
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null
  return hours * 60 + mins
}

export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** True when start is on the 04:00–09:00 / 15-minute grid. */
export function isOnStartGrid(start: string): boolean {
  const mins = parseStartMinutes(start)
  if (mins == null) return false
  if (mins < START_GRID_MIN || mins > START_GRID_MAX) return false
  return (mins - START_GRID_MIN) % START_GRID_STEP === 0
}

/** YYYY-MM-DD calendar day as a UTC noon Date (stable across TZ). */
export function parseDateOnly(raw: string): Date | null {
  const s = asTrimmed(raw)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(`${s}T12:00:00.000Z`)
  if (Number.isNaN(d.getTime())) return null
  return d
}

export function formatDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** Add whole calendar days to a YYYY-MM-DD string. */
export function addDays(dateOnly: string, days: number): string | null {
  const d = parseDateOnly(dateOnly)
  if (!d) return null
  d.setUTCDate(d.getUTCDate() + days)
  return formatDateOnly(d)
}

/** Days from `today` to `date` (both YYYY-MM-DD). Negative when date is before today. */
export function daysFromToday(today: string, date: string): number | null {
  const a = parseDateOnly(today)
  const b = parseDateOnly(date)
  if (!a || !b) return null
  return Math.round((b.getTime() - a.getTime()) / 86_400_000)
}

/**
 * Last-four digit field. Empty is allowed.
 * Any digit string longer than four is refused (label is separate).
 */
export function validateLastFourDigits(
  raw: unknown,
  fieldLabel: string,
): { ok: true; value: string } | { ok: false; error: string } {
  const value = asTrimmed(raw)
  if (!value) return { ok: true, value: '' }
  const digits = value.replace(/\D/g, '')
  if (digits.length > 4) {
    return {
      ok: false,
      error: `${fieldLabel} stores the last four digits only.`,
    }
  }
  // Refuse when the raw string has more digit characters than four,
  // or when non-digit noise leaves more than four digits after strip —
  // already covered. Also refuse if the original has digit runs > 4.
  if (/\d{5,}/.test(value)) {
    return {
      ok: false,
      error: `${fieldLabel} stores the last four digits only.`,
    }
  }
  return { ok: true, value: digits.slice(0, 4) }
}

export type BookShiftDecisionInput = {
  /** YYYY-MM-DD — injected so tests need no clock. */
  today: string
  /** Instant used for lead-time (ISO or Date). */
  now: Date
  date: string
  vehicleId: string
  stationId: string
  driverUserId: string
  shiftTypeKey: string
  access: FleetVehicleAccessKind
  requestedStart: string
  createdBy: string
  /** Already resolved: Onboarding off / disabled / false → false. */
  isBookable: boolean
  /** Driver self-create (not staff book-for-other). */
  isDriverCreate: boolean
  /** Staff book-for-other skips lead time. */
  skipLeadTime: boolean
  /** Leave row for this driver+date → true. Blocks new occupying booking. */
  onLeave: boolean
  /** Rental row for this vehicle+date → true. Blocks booking. */
  isRented: boolean
  /** Holiday on this date — informational only; does not refuse create. */
  isHoliday: boolean
  shiftType: FleetShiftTypeRecord | null
  /** Existing shifts that share this vehicle+date (fleet) or own-vehicle day. */
  vehicleDayShifts: readonly FleetShiftRecord[]
  /** Existing shifts for this driver on this date. */
  driverDayShifts: readonly FleetShiftRecord[]
  /** Own-vehicle booking (empty vehicle id). */
  isOwnVehicle: boolean
  /** Station must be published for own vehicle. */
  stationPublished: boolean
  /**
   * Access row for this driver on this vehicle.
   * Null when missing — fleet car create refuses. Own vehicle ignores this.
   * A car assignment does not make anyone bookable; bookable is separate.
   */
  driverVehicleAccess: FleetVehicleAccessKind | null
  newId: () => string
}

export type BookShiftWrite =
  | { kind: 'insert'; shift: FleetShiftRecord }
  | { kind: 'reject'; shift: FleetShiftRecord }
  | { kind: 'insert_after_rejects'; rejects: FleetShiftRecord[]; shift: FleetShiftRecord }

/**
 * Decide a book. Pure — no I/O.
 * Leave true refuses a new occupying booking and does not cancel existing ones.
 * Holiday does not refuse.
 */
export function decideBookShift(
  input: BookShiftDecisionInput,
):
  | { ok: true; writes: BookShiftWrite[] }
  | { ok: false; error: string } {
  if (!input.isBookable) {
    return { ok: false, error: 'Driver is not bookable.' }
  }

  const date = asTrimmed(input.date)
  if (!parseDateOnly(date)) return { ok: false, error: 'Shift date is required.' }
  const today = asTrimmed(input.today)
  if (!parseDateOnly(today)) return { ok: false, error: 'Today is required.' }

  const driverUserId = asTrimmed(input.driverUserId)
  if (!driverUserId) return { ok: false, error: 'Driver is required.' }

  const stationId = asTrimmed(input.stationId)
  if (!stationId) return { ok: false, error: 'Station is required.' }

  const shiftTypeKey = asTrimmed(input.shiftTypeKey)
  if (!shiftTypeKey) return { ok: false, error: 'Shift type is required.' }

  if (!input.shiftType || !input.shiftType.enabled) {
    return { ok: false, error: 'Unknown or disabled shift type.' }
  }
  if (input.shiftType.key !== shiftTypeKey) {
    return { ok: false, error: 'Unknown or disabled shift type.' }
  }

  if (input.isDriverCreate && input.shiftType.managerOnly) {
    return { ok: false, error: 'That shift type is manager-only.' }
  }

  const requestedStart = asTrimmed(input.requestedStart)
  if (!isOnStartGrid(requestedStart)) {
    return { ok: false, error: 'Start must be on the 04:00–09:00 grid (15 minutes).' }
  }

  if (
    input.isDriverCreate &&
    shiftTypeKey === '4tour' &&
    (parseStartMinutes(requestedStart) ?? 0) > FOUR_TOUR_DRIVER_MAX_MINUTES
  ) {
    return { ok: false, error: 'Driver-created 4tour starts only through 06:00.' }
  }

  // Leave blocks a new occupying booking. It does not cancel one already there.
  if (input.onLeave) {
    return { ok: false, error: 'Driver is on leave that day.' }
  }

  // A rented day cannot be booked.
  if (input.isRented) {
    return { ok: false, error: 'Vehicle is rented that day.' }
  }

  // Holiday does not refuse create. Coverage helper skips that date separately.
  void input.isHoliday

  const isOwn = input.isOwnVehicle || !asTrimmed(input.vehicleId)
  const vehicleId = isOwn ? '' : asTrimmed(input.vehicleId)
  const access: FleetVehicleAccessKind = isOwn ? 'priority' : input.access

  if (isOwn) {
    if (!input.stationPublished) {
      return { ok: false, error: 'Own vehicle requires a published station.' }
    }
  } else if (!vehicleId) {
    return { ok: false, error: 'Vehicle is required.' }
  } else if (input.driverVehicleAccess !== access) {
    // Fleet checks vehicle access itself. Missing or mismatched row refuses.
    return { ok: false, error: 'Driver does not have that vehicle access.' }
  }

  if (access !== 'priority' && access !== 'secondary') {
    return { ok: false, error: 'Access must be priority or secondary.' }
  }

  const horizon = access === 'secondary' ? SECONDARY_HORIZON_DAYS : PRIORITY_HORIZON_DAYS
  const offset = daysFromToday(today, date)
  if (offset == null) return { ok: false, error: 'Invalid date.' }
  if (offset < 0) return { ok: false, error: 'Cannot book a past date.' }
  if (offset > horizon) {
    return {
      ok: false,
      error:
        access === 'secondary'
          ? `Secondary booking horizon is ${SECONDARY_HORIZON_DAYS} days.`
          : `Priority booking horizon is ${PRIORITY_HORIZON_DAYS} days.`,
    }
  }

  if (!input.skipLeadTime) {
    const startMins = parseStartMinutes(requestedStart)
    if (startMins == null) {
      return { ok: false, error: 'Start must be on the 04:00–09:00 grid (15 minutes).' }
    }
    const startAt = new Date(`${date}T00:00:00.000Z`)
    startAt.setUTCMinutes(startMins)
    const leadMs = LEAD_TIME_HOURS * 60 * 60 * 1000
    if (startAt.getTime() - input.now.getTime() < leadMs) {
      return { ok: false, error: `Lead time is ${LEAD_TIME_HOURS} hours.` }
    }
  }

  // Driver already occupying or pending that day.
  for (const row of input.driverDayShifts) {
    if (holdsVehicleSlot(row.status)) {
      return { ok: false, error: 'Driver already has a shift that day.' }
    }
  }

  const vehicleRows = input.vehicleDayShifts.filter((row) =>
    isOwn ? row.vehicleId === '' : row.vehicleId === vehicleId,
  )

  const occupying = vehicleRows.filter((row) => isOccupyingStatus(row.status))
  if (occupying.length > 0) {
    return { ok: false, error: 'Vehicle is already booked that day.' }
  }

  const pending = vehicleRows.filter((row) => row.status === 'pending_approval')

  const nowIso = input.now.toISOString()
  const baseShift: Omit<FleetShiftRecord, 'id' | 'status'> = {
    date,
    vehicleId,
    stationId,
    driverUserId,
    shiftTypeKey,
    access,
    requestedStart,
    confirmedStart: '',
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: asTrimmed(input.createdBy) || driverUserId,
  }

  // Own vehicle books as sent.
  if (isOwn) {
    const shift: FleetShiftRecord = {
      ...baseShift,
      id: input.newId(),
      status: 'sent',
      access: 'priority',
      vehicleId: '',
    }
    return { ok: true, writes: [{ kind: 'insert', shift }] }
  }

  if (access === 'priority') {
    const rejects: FleetShiftRecord[] = pending.map((row) => ({
      ...row,
      status: 'rejected' as const,
      updatedAt: nowIso,
    }))
    const shift: FleetShiftRecord = {
      ...baseShift,
      id: input.newId(),
      status: 'sent',
    }
    if (rejects.length > 0) {
      return {
        ok: true,
        writes: [{ kind: 'insert_after_rejects', rejects, shift }],
      }
    }
    return { ok: true, writes: [{ kind: 'insert', shift }] }
  }

  // Secondary → pending_approval. One pending per vehicle per day.
  if (pending.length > 0) {
    return { ok: false, error: 'A pending request already holds that vehicle day.' }
  }

  const shift: FleetShiftRecord = {
    ...baseShift,
    id: input.newId(),
    status: 'pending_approval',
  }
  return { ok: true, writes: [{ kind: 'insert', shift }] }
}

export type CancelShiftDecisionInput = {
  today: string
  shift: FleetShiftRecord
  /** Actor is the shift driver. */
  isDriver: boolean
  /** App admin or admin.fleet edit. */
  isStaff: boolean
}

/**
 * Driver may withdraw pending_approval anytime.
 * Driver may cancel occupying only when date > today + 14 days.
 * Staff may cancel inside the lock.
 */
export function decideCancelShift(
  input: CancelShiftDecisionInput,
):
  | { ok: true; shift: FleetShiftRecord }
  | { ok: false; error: string } {
  const { shift } = input
  if (shift.status === 'cancelled' || shift.status === 'rejected' || shift.status === 'completed') {
    return { ok: false, error: 'Shift is already closed.' }
  }

  if (shift.status === 'pending_approval') {
    if (!input.isDriver && !input.isStaff) {
      return { ok: false, error: 'Not allowed to withdraw this request.' }
    }
    return {
      ok: true,
      shift: { ...shift, status: 'cancelled', updatedAt: new Date().toISOString() },
    }
  }

  if (!isOccupyingStatus(shift.status)) {
    return { ok: false, error: 'Shift cannot be cancelled.' }
  }

  if (input.isStaff) {
    return {
      ok: true,
      shift: { ...shift, status: 'cancelled', updatedAt: new Date().toISOString() },
    }
  }

  if (!input.isDriver) {
    return { ok: false, error: 'Not allowed to cancel this shift.' }
  }

  const unlockDate = addDays(input.today, CANCEL_LOCK_DAYS)
  if (!unlockDate) return { ok: false, error: 'Invalid today.' }
  // Cancel only when the shift date is after today + 14 days.
  if (shift.date <= unlockDate) {
    return {
      ok: false,
      error: `Cancel lock is ${CANCEL_LOCK_DAYS} days.`,
    }
  }

  return {
    ok: true,
    shift: { ...shift, status: 'cancelled', updatedAt: new Date().toISOString() },
  }
}

export type ApproveShiftDecisionInput = {
  shift: FleetShiftRecord
  /** Target driver must still be bookable. */
  isBookable: boolean
}

/** Approve moves pending_approval → accepted. */
export function decideApproveShift(
  input: ApproveShiftDecisionInput,
):
  | { ok: true; shift: FleetShiftRecord }
  | { ok: false; error: string } {
  if (!input.isBookable) {
    return { ok: false, error: 'Driver is not bookable.' }
  }
  if (input.shift.status !== 'pending_approval') {
    return { ok: false, error: 'Only a pending request can be approved.' }
  }
  return {
    ok: true,
    shift: {
      ...input.shift,
      status: 'accepted',
      updatedAt: new Date().toISOString(),
    },
  }
}

export type ReassignShiftDecisionInput = {
  shift: FleetShiftRecord
  newDriverUserId: string
  isBookable: boolean
  /** Other shifts for the new driver on that day. */
  newDriverDayShifts: readonly FleetShiftRecord[]
}

/**
 * Reassign an occupying shift to another bookable free driver.
 * Caller does not write a ticket.
 */
export function decideReassignShift(
  input: ReassignShiftDecisionInput,
):
  | { ok: true; shift: FleetShiftRecord }
  | { ok: false; error: string } {
  if (!isOccupyingStatus(input.shift.status)) {
    return { ok: false, error: 'Only an occupying shift can be reassigned.' }
  }
  const newDriverUserId = asTrimmed(input.newDriverUserId)
  if (!newDriverUserId) return { ok: false, error: 'New driver is required.' }
  if (newDriverUserId === input.shift.driverUserId) {
    return { ok: false, error: 'Driver is already assigned.' }
  }
  if (!input.isBookable) {
    return { ok: false, error: 'Driver is not bookable.' }
  }
  for (const row of input.newDriverDayShifts) {
    if (row.id === input.shift.id) continue
    if (holdsVehicleSlot(row.status)) {
      return { ok: false, error: 'Driver already has a shift that day.' }
    }
  }
  return {
    ok: true,
    shift: {
      ...input.shift,
      driverUserId: newDriverUserId,
      updatedAt: new Date().toISOString(),
    },
  }
}
