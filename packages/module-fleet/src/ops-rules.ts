/**
 * product:fleet pure leave / holiday / rental / home-run rules (slice 3).
 * Store and in-memory bag call these. Unit tests need no database.
 */

import { addDays, formatDateOnly, parseDateOnly } from './shift-rules'
import type {
  FleetHolidayKind,
  FleetHolidayRecord,
  FleetHomeRunClaimRecord,
  FleetHomeRunClaimStatus,
  FleetLeaveRecord,
  FleetRentalCompanyRecord,
  FleetRentalRecord,
  FleetShiftRecord,
  FleetVehicleAccessKind,
} from './types'

export const HOME_RUN_DEFAULT_RATE = 120

/** Seeded Easter offsets when those rows are absent: Good Friday, Easter Monday, Whit Monday. */
export const SEEDED_EASTER_OFFSETS: ReadonlyArray<{
  id: string
  offset: number
  label: string
}> = [
  { id: 'fholiday_easter_m2', offset: -2, label: 'Good Friday' },
  { id: 'fholiday_easter_p1', offset: 1, label: 'Easter Monday' },
  { id: 'fholiday_easter_p50', offset: 50, label: 'Whit Monday' },
]

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function asInt(raw: unknown, fallback = 0): number {
  if (raw == null || raw === '') return fallback
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim())
  if (!Number.isFinite(n)) return fallback
  return Math.floor(n)
}

function asBool(raw: unknown, fallback = false): boolean {
  if (typeof raw === 'boolean') return raw
  if (raw == null || raw === '') return fallback
  const s = String(raw).trim().toLowerCase()
  if (s === '1' || s === 'true' || s === 'on' || s === 'yes') return true
  if (s === '0' || s === 'false' || s === 'off' || s === 'no') return false
  return fallback
}

export function isHolidayKind(raw: string): raw is FleetHolidayKind {
  return raw === 'annual' || raw === 'once' || raw === 'easter'
}

export function isHomeRunClaimStatus(raw: string): raw is FleetHomeRunClaimStatus {
  return raw === 'pending' || raw === 'approved' || raw === 'denied'
}

/** Cancel or reject of the shift deletes the home-run claim. */
export function shiftStatusDeletesHomeRunClaim(status: string): boolean {
  return status === 'cancelled' || status === 'rejected'
}

/**
 * Easter Sunday (Gregorian) as YYYY-MM-DD — Meeus/Jones/Butcher.
 * Uses UTC noon so the calendar day is stable across timezones.
 */
export function easterSundayDateOnly(year: number): string | null {
  if (!Number.isInteger(year) || year < 1583 || year > 4099) return null
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return formatDateOnly(new Date(Date.UTC(year, month - 1, day, 12, 0, 0)))
}

/** True when `date` (YYYY-MM-DD) matches this holiday row for that calendar year. */
export function holidayMatchesDate(
  holiday: FleetHolidayRecord,
  date: string,
): boolean {
  const d = parseDateOnly(date)
  if (!d) return false
  if (holiday.kind === 'once') {
    return holiday.onceDate === date
  }
  if (holiday.kind === 'annual') {
    return d.getUTCMonth() + 1 === holiday.month && d.getUTCDate() === holiday.day
  }
  if (holiday.kind === 'easter') {
    const easter = easterSundayDateOnly(d.getUTCFullYear())
    if (!easter) return false
    const target = addDays(easter, holiday.easterOffset)
    return target === date
  }
  return false
}

export function isHolidayDate(
  date: string,
  holidays: readonly FleetHolidayRecord[],
): boolean {
  return holidays.some((h) => holidayMatchesDate(h, date))
}

/**
 * Pure coverage helper — returns dates that are not holidays.
 * A shift on a holiday still shows; coverage simply skips that date.
 */
export function filterCoverageDates(
  dates: readonly string[],
  holidays: readonly FleetHolidayRecord[],
): string[] {
  return dates.filter((date) => !isHolidayDate(date, holidays))
}

/** Plan Easter seed inserts — never rewrite an existing holiday. */
export function planEasterHolidaySeed(
  existing: readonly FleetHolidayRecord[],
): Array<{ id: string; offset: number; label: string }> {
  const existingOffsets = new Set(
    existing.filter((h) => h.kind === 'easter').map((h) => h.easterOffset),
  )
  return SEEDED_EASTER_OFFSETS.filter((seed) => !existingOffsets.has(seed.offset))
}

export type LeaveFieldInput = {
  userId?: unknown
  date?: unknown
}

export function validateLeaveFields(
  input: LeaveFieldInput,
):
  | { ok: true; values: { userId: string; date: string } }
  | { ok: false; error: string } {
  const userId = asTrimmed(input.userId)
  const date = asTrimmed(input.date)
  if (!userId) return { ok: false, error: 'User is required.' }
  if (!parseDateOnly(date)) return { ok: false, error: 'Leave date is required.' }
  return { ok: true, values: { userId, date } }
}

/**
 * Create leave. A second row for the same person and day is refused.
 * Does not cancel an existing shift.
 */
export function decideCreateLeave(input: {
  userId: unknown
  date: unknown
  existing: readonly FleetLeaveRecord[]
  newId: () => string
  nowIso?: string
}):
  | { ok: true; leave: FleetLeaveRecord }
  | { ok: false; error: string } {
  const parsed = validateLeaveFields(input)
  if (!parsed.ok) return parsed
  const duplicate = input.existing.some(
    (row) => row.userId === parsed.values.userId && row.date === parsed.values.date,
  )
  if (duplicate) {
    return { ok: false, error: 'Leave already exists for that person and day.' }
  }
  return {
    ok: true,
    leave: {
      id: input.newId(),
      userId: parsed.values.userId,
      date: parsed.values.date,
      createdAt: input.nowIso ?? new Date().toISOString(),
    },
  }
}

export type HolidayFieldInput = {
  kind?: unknown
  month?: unknown
  day?: unknown
  onceDate?: unknown
  easterOffset?: unknown
  label?: unknown
}

export function validateHolidayFields(
  input: HolidayFieldInput,
):
  | {
      ok: true
      values: {
        kind: FleetHolidayKind
        month: number
        day: number
        onceDate: string
        easterOffset: number
        label: string
      }
    }
  | { ok: false; error: string } {
  const kind = asTrimmed(input.kind)
  if (!isHolidayKind(kind)) {
    return { ok: false, error: 'Holiday kind must be annual, once, or easter.' }
  }
  const label = asTrimmed(input.label)
  if (kind === 'annual') {
    const month = asInt(input.month, 0)
    const day = asInt(input.day, 0)
    if (month < 1 || month > 12) return { ok: false, error: 'Month must be 1–12.' }
    if (day < 1 || day > 31) return { ok: false, error: 'Day must be 1–31.' }
    return {
      ok: true,
      values: { kind, month, day, onceDate: '', easterOffset: 0, label },
    }
  }
  if (kind === 'once') {
    const onceDate = asTrimmed(input.onceDate)
    if (!parseDateOnly(onceDate)) {
      return { ok: false, error: 'Once holiday needs a YYYY-MM-DD date.' }
    }
    return {
      ok: true,
      values: { kind, month: 0, day: 0, onceDate, easterOffset: 0, label },
    }
  }
  const easterOffset = asInt(input.easterOffset, Number.NaN)
  if (!Number.isFinite(easterOffset)) {
    return { ok: false, error: 'Easter offset is required.' }
  }
  return {
    ok: true,
    values: {
      kind,
      month: 0,
      day: 0,
      onceDate: '',
      easterOffset,
      label,
    },
  }
}

export function decideCreateHoliday(input: {
  kind?: unknown
  month?: unknown
  day?: unknown
  onceDate?: unknown
  easterOffset?: unknown
  label?: unknown
  newId: () => string
  nowIso?: string
}):
  | { ok: true; holiday: FleetHolidayRecord }
  | { ok: false; error: string } {
  const parsed = validateHolidayFields(input)
  if (!parsed.ok) return parsed
  return {
    ok: true,
    holiday: {
      id: input.newId(),
      ...parsed.values,
      createdAt: input.nowIso ?? new Date().toISOString(),
    },
  }
}

export type RentalCompanyFieldInput = {
  name?: unknown
  published?: unknown
}

export function validateRentalCompanyFields(
  input: RentalCompanyFieldInput,
):
  | { ok: true; values: { name: string; published: boolean } }
  | { ok: false; error: string } {
  const name = asTrimmed(input.name)
  if (!name) return { ok: false, error: 'Company name is required.' }
  return {
    ok: true,
    values: { name, published: asBool(input.published, false) },
  }
}

export function decideCreateRentalCompany(input: {
  name?: unknown
  published?: unknown
  newId: () => string
  nowIso?: string
}):
  | { ok: true; company: FleetRentalCompanyRecord }
  | { ok: false; error: string } {
  const parsed = validateRentalCompanyFields(input)
  if (!parsed.ok) return parsed
  const now = input.nowIso ?? new Date().toISOString()
  return {
    ok: true,
    company: {
      id: input.newId(),
      name: parsed.values.name,
      published: parsed.values.published,
      createdAt: now,
      updatedAt: now,
    },
  }
}

export type RentalFieldInput = {
  vehicleId?: unknown
  companyId?: unknown
  date?: unknown
  label?: unknown
  note?: unknown
}

export function validateRentalFields(
  input: RentalFieldInput,
):
  | {
      ok: true
      values: {
        vehicleId: string
        companyId: string
        date: string
        label: string
        note: string
      }
    }
  | { ok: false; error: string } {
  const vehicleId = asTrimmed(input.vehicleId)
  const companyId = asTrimmed(input.companyId)
  const date = asTrimmed(input.date)
  if (!vehicleId) {
    return { ok: false, error: 'Vehicle is required. Own vehicle is not a rental.' }
  }
  if (!companyId) return { ok: false, error: 'Rental company is required.' }
  if (!parseDateOnly(date)) return { ok: false, error: 'Rental date is required.' }
  return {
    ok: true,
    values: {
      vehicleId,
      companyId,
      date,
      label: asTrimmed(input.label),
      note: asTrimmed(input.note),
    },
  }
}

/**
 * Create rental. Unique on vehicle + date.
 * Empty vehicle id (own vehicle) is refused — not a rental.
 */
export function decideCreateRental(input: {
  vehicleId?: unknown
  companyId?: unknown
  date?: unknown
  label?: unknown
  note?: unknown
  existing: readonly FleetRentalRecord[]
  newId: () => string
  nowIso?: string
}):
  | { ok: true; rental: FleetRentalRecord }
  | { ok: false; error: string } {
  const parsed = validateRentalFields(input)
  if (!parsed.ok) return parsed
  const duplicate = input.existing.some(
    (row) =>
      row.vehicleId === parsed.values.vehicleId && row.date === parsed.values.date,
  )
  if (duplicate) {
    return { ok: false, error: 'Rental already exists for that vehicle and day.' }
  }
  return {
    ok: true,
    rental: {
      id: input.newId(),
      ...parsed.values,
      createdAt: input.nowIso ?? new Date().toISOString(),
    },
  }
}

/** Leg figure: max(0, km − free) × rate. Stays on the claim. */
export function homeRunLegAmount(km: number, freeKm: number, rate: number): number {
  const k = Number.isFinite(km) ? Math.floor(km) : 0
  const free = Number.isFinite(freeKm) ? Math.floor(freeKm) : 0
  const r = Number.isFinite(rate) ? Math.floor(rate) : 0
  return Math.max(0, k - free) * Math.max(0, r)
}

export type CreateHomeRunClaimInput = {
  shift: FleetShiftRecord | null
  /** Existing claim on this shift, if any. */
  existingClaim: FleetHomeRunClaimRecord | null
  tookUserId: unknown
  returnUserId: unknown
  returnDate: unknown
  leg1Km: unknown
  leg2Km: unknown
  /**
   * Already resolved from Onboarding identity facts.
   * Pack off / disabled door / allow false → false.
   */
  homeRunAllow: boolean
  freeKm: number
  /** Defaults to 120 until approve. */
  rate?: number
  newId: () => string
  nowIso?: string
}

/**
 * Create a home-run claim. Priority access + home-run allow required.
 * One claim per shift. Does not post to Ledger or create a payment.
 */
export function decideCreateHomeRunClaim(
  input: CreateHomeRunClaimInput,
):
  | { ok: true; claim: FleetHomeRunClaimRecord }
  | { ok: false; error: string } {
  if (!input.homeRunAllow) {
    return { ok: false, error: 'Home-run is not allowed for this driver.' }
  }
  if (!input.shift) return { ok: false, error: 'Shift not found.' }
  if (input.existingClaim) {
    return { ok: false, error: 'A home-run claim already exists for this shift.' }
  }
  const access: FleetVehicleAccessKind = input.shift.access
  if (access !== 'priority') {
    return { ok: false, error: 'Home-run requires priority vehicle access.' }
  }

  const tookUserId = asTrimmed(input.tookUserId)
  const returnUserId = asTrimmed(input.returnUserId)
  const returnDate = asTrimmed(input.returnDate)
  if (!tookUserId) return { ok: false, error: 'Took user is required.' }
  if (!returnUserId) return { ok: false, error: 'Return user is required.' }
  if (!parseDateOnly(returnDate)) {
    return { ok: false, error: 'Return date is required.' }
  }

  const freeKm = Math.max(0, asInt(input.freeKm, 0))
  const rate = Math.max(0, asInt(input.rate, HOME_RUN_DEFAULT_RATE))
  const leg1Km = Math.max(0, asInt(input.leg1Km, 0))
  const leg2Km = Math.max(0, asInt(input.leg2Km, 0))
  const now = input.nowIso ?? new Date().toISOString()

  return {
    ok: true,
    claim: {
      id: input.newId(),
      shiftId: input.shift.id,
      tookUserId,
      returnUserId,
      returnDate,
      leg1Km,
      leg1FreeKm: freeKm,
      leg1Rate: rate,
      leg1Amount: homeRunLegAmount(leg1Km, freeKm, rate),
      leg2Km,
      leg2FreeKm: freeKm,
      leg2Rate: rate,
      leg2Amount: homeRunLegAmount(leg2Km, freeKm, rate),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    },
  }
}

/**
 * Approve snapshots km, free km, and rate on the claim.
 * A later Onboarding free-km change does not alter an approved claim.
 */
export function decideApproveHomeRunClaim(input: {
  claim: FleetHomeRunClaimRecord | null
  /** Optional override at approve time — otherwise keep claim figures. */
  freeKm?: number
  rate?: number
  nowIso?: string
}):
  | { ok: true; claim: FleetHomeRunClaimRecord }
  | { ok: false; error: string } {
  if (!input.claim) return { ok: false, error: 'Claim not found.' }
  if (input.claim.status !== 'pending') {
    return { ok: false, error: 'Only a pending claim can be approved.' }
  }
  const free1 =
    input.freeKm != null ? Math.max(0, asInt(input.freeKm, 0)) : input.claim.leg1FreeKm
  const free2 =
    input.freeKm != null ? Math.max(0, asInt(input.freeKm, 0)) : input.claim.leg2FreeKm
  const rate1 =
    input.rate != null ? Math.max(0, asInt(input.rate, HOME_RUN_DEFAULT_RATE)) : input.claim.leg1Rate
  const rate2 =
    input.rate != null ? Math.max(0, asInt(input.rate, HOME_RUN_DEFAULT_RATE)) : input.claim.leg2Rate
  const now = input.nowIso ?? new Date().toISOString()
  return {
    ok: true,
    claim: {
      ...input.claim,
      leg1FreeKm: free1,
      leg1Rate: rate1,
      leg1Amount: homeRunLegAmount(input.claim.leg1Km, free1, rate1),
      leg2FreeKm: free2,
      leg2Rate: rate2,
      leg2Amount: homeRunLegAmount(input.claim.leg2Km, free2, rate2),
      status: 'approved',
      updatedAt: now,
    },
  }
}

export function decideDenyHomeRunClaim(input: {
  claim: FleetHomeRunClaimRecord | null
  nowIso?: string
}):
  | { ok: true; claim: FleetHomeRunClaimRecord }
  | { ok: false; error: string } {
  if (!input.claim) return { ok: false, error: 'Claim not found.' }
  if (input.claim.status !== 'pending') {
    return { ok: false, error: 'Only a pending claim can be denied.' }
  }
  return {
    ok: true,
    claim: {
      ...input.claim,
      status: 'denied',
      updatedAt: input.nowIso ?? new Date().toISOString(),
    },
  }
}
