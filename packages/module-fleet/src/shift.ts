/**
 * Fleet shift orchestration + in-memory bag for unit tests.
 * Production store wires the same decide* helpers against Postgres.
 * Bookable / home-run facts are injected — tests never need Onboarding or a live DB.
 */

import { randomUUID } from 'node:crypto'

import {
  decideApproveHomeRunClaim,
  decideCreateHomeRunClaim,
  decideCreateLeave,
  decideCreateRental,
  decideCreateRentalCompany,
  decideDenyHomeRunClaim,
  filterCoverageDates,
  isHolidayDate,
  shiftStatusDeletesHomeRunClaim,
} from './ops-rules'
import {
  decideApproveShift,
  decideBookShift,
  decideCancelShift,
  decideReassignShift,
  formatDateOnly,
  type BookShiftDecisionInput,
} from './shift-rules'
import type {
  FleetHolidayRecord,
  FleetHomeRunClaimMutationResult,
  FleetHomeRunClaimRecord,
  FleetLeaveRecord,
  FleetMutationResult,
  FleetRentalCompanyRecord,
  FleetRentalRecord,
  FleetShiftRecord,
  FleetShiftTypeRecord,
  FleetStationRecord,
  FleetVehicleAccessKind,
  FleetVehicleRecord,
} from './types'

export type FleetBookInput = {
  date: string
  vehicleId: string
  stationId: string
  driverUserId: string
  shiftTypeKey: string
  access: FleetVehicleAccessKind
  requestedStart: string
  createdBy: string
  isDriverCreate: boolean
  skipLeadTime: boolean
  /** When set, overrides bag leave lookup. */
  onLeave?: boolean
  /** When set, overrides bag rental lookup. */
  isRented?: boolean
  /** When set, overrides bag holiday lookup. */
  isHoliday?: boolean
}

export type FleetCancelInput = {
  shiftId: string
  actorUserId: string
  isStaff: boolean
}

export type FleetApproveInput = {
  shiftId: string
}

export type FleetReassignInput = {
  shiftId: string
  newDriverUserId: string
}

export type FleetBag = {
  stations: Map<string, FleetStationRecord>
  vehicles: Map<string, FleetVehicleRecord>
  shiftTypes: Map<string, FleetShiftTypeRecord>
  /** vehicleId → userId → access */
  access: Map<string, Map<string, FleetVehicleAccessKind>>
  shifts: Map<string, FleetShiftRecord>
  leave: Map<string, FleetLeaveRecord>
  holidays: Map<string, FleetHolidayRecord>
  rentalCompanies: Map<string, FleetRentalCompanyRecord>
  rentals: Map<string, FleetRentalRecord>
  homeRunClaims: Map<string, FleetHomeRunClaimRecord>
}

export type FleetMemoryDeps = {
  today: string
  now: Date
  newId: () => string
  /** Resolve bookable. Disabled / false → not bookable. */
  isUserBookable: (userId: string) => boolean | Promise<boolean>
  /**
   * Home-run allow + free km for a driver.
   * Onboarding off / disabled / allow false → allow false.
   */
  getHomeRunFacts: (
    userId: string,
  ) =>
    | { allow: boolean; freeKm: number }
    | Promise<{ allow: boolean; freeKm: number }>
}

function newShiftId(): string {
  return `fshift_${randomUUID().replace(/-/g, '')}`
}

function vehicleDayShifts(bag: FleetBag, date: string, vehicleId: string): FleetShiftRecord[] {
  const rows: FleetShiftRecord[] = []
  for (const row of bag.shifts.values()) {
    if (row.date !== date) continue
    if (row.vehicleId !== vehicleId) continue
    rows.push(row)
  }
  return rows
}

function driverDayShifts(bag: FleetBag, date: string, driverUserId: string): FleetShiftRecord[] {
  const rows: FleetShiftRecord[] = []
  for (const row of bag.shifts.values()) {
    if (row.date !== date) continue
    if (row.driverUserId !== driverUserId) continue
    rows.push(row)
  }
  return rows
}

function leaveKey(userId: string, date: string): string {
  return `${userId}|${date}`
}

function rentalKey(vehicleId: string, date: string): string {
  return `${vehicleId}|${date}`
}

function hasLeave(bag: FleetBag, userId: string, date: string): boolean {
  return bag.leave.has(leaveKey(userId.trim(), date.trim()))
}

function hasRental(bag: FleetBag, vehicleId: string, date: string): boolean {
  const id = vehicleId.trim()
  if (!id) return false
  return bag.rentals.has(rentalKey(id, date.trim()))
}

function deleteClaimsForShift(bag: FleetBag, shiftId: string) {
  for (const [id, claim] of bag.homeRunClaims) {
    if (claim.shiftId === shiftId) bag.homeRunClaims.delete(id)
  }
}

function maybeDeleteClaimForStatus(bag: FleetBag, shift: FleetShiftRecord) {
  if (shiftStatusDeletesHomeRunClaim(shift.status)) {
    deleteClaimsForShift(bag, shift.id)
  }
}

function applyWrites(
  bag: FleetBag,
  writes: ReturnType<typeof decideBookShift> extends
    | { ok: true; writes: infer W }
    | { ok: false; error: string }
    ? W
    : never,
) {
  for (const write of writes) {
    if (write.kind === 'insert') {
      bag.shifts.set(write.shift.id, write.shift)
    } else if (write.kind === 'reject') {
      bag.shifts.set(write.shift.id, write.shift)
      maybeDeleteClaimForStatus(bag, write.shift)
    } else if (write.kind === 'insert_after_rejects') {
      for (const rejected of write.rejects) {
        bag.shifts.set(rejected.id, rejected)
        maybeDeleteClaimForStatus(bag, rejected)
      }
      bag.shifts.set(write.shift.id, write.shift)
    }
  }
}

async function resolveBookable(
  deps: FleetMemoryDeps,
  userId: string,
): Promise<boolean> {
  try {
    return (await deps.isUserBookable(userId)) === true
  } catch {
    return false
  }
}

async function resolveHomeRunFacts(
  deps: FleetMemoryDeps,
  userId: string,
): Promise<{ allow: boolean; freeKm: number }> {
  try {
    const facts = await deps.getHomeRunFacts(userId)
    return {
      allow: facts.allow === true,
      freeKm: typeof facts.freeKm === 'number' && Number.isFinite(facts.freeKm) ? facts.freeKm : 0,
    }
  } catch {
    return { allow: false, freeKm: 0 }
  }
}

export async function applyBookShift(
  bag: FleetBag,
  input: FleetBookInput,
  deps: FleetMemoryDeps,
): Promise<FleetMutationResult> {
  const isBookable = await resolveBookable(deps, input.driverUserId)
  const isOwn = !String(input.vehicleId ?? '').trim()
  const station = bag.stations.get(input.stationId) ?? null
  const shiftType = [...bag.shiftTypes.values()].find((t) => t.key === input.shiftTypeKey) ?? null

  const driverVehicleAccess = isOwn
    ? null
    : bag.access.get(input.vehicleId)?.get(input.driverUserId) ?? null

  const holidays = [...bag.holidays.values()]
  const onLeave =
    input.onLeave !== undefined
      ? input.onLeave === true
      : hasLeave(bag, input.driverUserId, input.date)
  const isRented =
    input.isRented !== undefined
      ? input.isRented === true
      : hasRental(bag, isOwn ? '' : input.vehicleId, input.date)
  const holiday =
    input.isHoliday !== undefined
      ? input.isHoliday === true
      : isHolidayDate(input.date, holidays)

  const decisionInput: BookShiftDecisionInput = {
    today: deps.today,
    now: deps.now,
    date: input.date,
    vehicleId: isOwn ? '' : input.vehicleId,
    stationId: input.stationId,
    driverUserId: input.driverUserId,
    shiftTypeKey: input.shiftTypeKey,
    access: isOwn ? 'priority' : input.access,
    requestedStart: input.requestedStart,
    createdBy: input.createdBy,
    isBookable,
    isDriverCreate: input.isDriverCreate,
    skipLeadTime: input.skipLeadTime,
    onLeave,
    isRented,
    isHoliday: holiday,
    shiftType,
    vehicleDayShifts: vehicleDayShifts(bag, input.date, isOwn ? '' : input.vehicleId),
    driverDayShifts: driverDayShifts(bag, input.date, input.driverUserId),
    isOwnVehicle: isOwn,
    stationPublished: station?.published === true,
    driverVehicleAccess,
    newId: deps.newId,
  }

  const decision = decideBookShift(decisionInput)
  if (!decision.ok) return decision
  applyWrites(bag, decision.writes)
  const last = decision.writes[decision.writes.length - 1]
  const shift =
    last.kind === 'insert'
      ? last.shift
      : last.kind === 'insert_after_rejects'
        ? last.shift
        : last.shift
  return { ok: true, shift }
}

export async function applyCancelShift(
  bag: FleetBag,
  input: FleetCancelInput,
  deps: Pick<FleetMemoryDeps, 'today'>,
): Promise<FleetMutationResult> {
  const current = bag.shifts.get(input.shiftId)
  if (!current) return { ok: false, error: 'Shift not found.' }
  const decision = decideCancelShift({
    today: deps.today,
    shift: current,
    isDriver: input.actorUserId === current.driverUserId,
    isStaff: input.isStaff,
  })
  if (!decision.ok) return decision
  bag.shifts.set(decision.shift.id, decision.shift)
  maybeDeleteClaimForStatus(bag, decision.shift)
  return { ok: true, shift: decision.shift }
}

/** Staff reject → rejected. Deletes home-run claim. */
export async function applyRejectShift(
  bag: FleetBag,
  input: { shiftId: string },
): Promise<FleetMutationResult> {
  const current = bag.shifts.get(input.shiftId)
  if (!current) return { ok: false, error: 'Shift not found.' }
  if (current.status === 'rejected' || current.status === 'cancelled' || current.status === 'completed') {
    return { ok: false, error: 'Shift is already closed.' }
  }
  const shift: FleetShiftRecord = {
    ...current,
    status: 'rejected',
    updatedAt: new Date().toISOString(),
  }
  bag.shifts.set(shift.id, shift)
  maybeDeleteClaimForStatus(bag, shift)
  return { ok: true, shift }
}

export async function applyApproveShift(
  bag: FleetBag,
  input: FleetApproveInput,
  deps: FleetMemoryDeps,
): Promise<FleetMutationResult> {
  const current = bag.shifts.get(input.shiftId)
  if (!current) return { ok: false, error: 'Shift not found.' }
  const isBookable = await resolveBookable(deps, current.driverUserId)
  const decision = decideApproveShift({ shift: current, isBookable })
  if (!decision.ok) return decision
  bag.shifts.set(decision.shift.id, decision.shift)
  return { ok: true, shift: decision.shift }
}

export async function applyReassignShift(
  bag: FleetBag,
  input: FleetReassignInput,
  deps: FleetMemoryDeps,
): Promise<FleetMutationResult> {
  const current = bag.shifts.get(input.shiftId)
  if (!current) return { ok: false, error: 'Shift not found.' }
  const isBookable = await resolveBookable(deps, input.newDriverUserId)
  const decision = decideReassignShift({
    shift: current,
    newDriverUserId: input.newDriverUserId,
    isBookable,
    newDriverDayShifts: driverDayShifts(bag, current.date, input.newDriverUserId),
  })
  if (!decision.ok) return decision
  bag.shifts.set(decision.shift.id, decision.shift)
  return { ok: true, shift: decision.shift }
}

export async function applyCreateHomeRunClaim(
  bag: FleetBag,
  input: {
    shiftId: string
    tookUserId: string
    returnUserId: string
    returnDate: string
    leg1Km: number
    leg2Km: number
  },
  deps: FleetMemoryDeps,
): Promise<FleetHomeRunClaimMutationResult> {
  const shift = bag.shifts.get(input.shiftId) ?? null
  const existing =
    [...bag.homeRunClaims.values()].find((c) => c.shiftId === input.shiftId) ?? null
  const driverId = shift?.driverUserId ?? ''
  const facts = await resolveHomeRunFacts(deps, driverId)
  const decision = decideCreateHomeRunClaim({
    shift,
    existingClaim: existing,
    tookUserId: input.tookUserId,
    returnUserId: input.returnUserId,
    returnDate: input.returnDate,
    leg1Km: input.leg1Km,
    leg2Km: input.leg2Km,
    homeRunAllow: facts.allow,
    freeKm: facts.freeKm,
    newId: deps.newId,
    nowIso: deps.now.toISOString(),
  })
  if (!decision.ok) return decision
  bag.homeRunClaims.set(decision.claim.id, decision.claim)
  return decision
}

export function applyApproveHomeRunClaim(
  bag: FleetBag,
  input: { claimId: string; freeKm?: number; rate?: number },
  deps: Pick<FleetMemoryDeps, 'now'>,
): FleetHomeRunClaimMutationResult {
  const claim = bag.homeRunClaims.get(input.claimId) ?? null
  const decision = decideApproveHomeRunClaim({
    claim,
    freeKm: input.freeKm,
    rate: input.rate,
    nowIso: deps.now.toISOString(),
  })
  if (!decision.ok) return decision
  bag.homeRunClaims.set(decision.claim.id, decision.claim)
  return decision
}

export function applyDenyHomeRunClaim(
  bag: FleetBag,
  input: { claimId: string },
  deps: Pick<FleetMemoryDeps, 'now'>,
): FleetHomeRunClaimMutationResult {
  const claim = bag.homeRunClaims.get(input.claimId) ?? null
  const decision = decideDenyHomeRunClaim({
    claim,
    nowIso: deps.now.toISOString(),
  })
  if (!decision.ok) return decision
  bag.homeRunClaims.set(decision.claim.id, decision.claim)
  return decision
}

/** In-memory Fleet bag for unit tests (no database). */
export function createFleetMemory(opts?: {
  today?: string
  now?: Date
  newId?: () => string
  isUserBookable?: (userId: string) => boolean | Promise<boolean>
  getHomeRunFacts?: (
    userId: string,
  ) =>
    | { allow: boolean; freeKm: number }
    | Promise<{ allow: boolean; freeKm: number }>
}) {
  const bag: FleetBag = {
    stations: new Map(),
    vehicles: new Map(),
    shiftTypes: new Map(),
    access: new Map(),
    shifts: new Map(),
    leave: new Map(),
    holidays: new Map(),
    rentalCompanies: new Map(),
    rentals: new Map(),
    homeRunClaims: new Map(),
  }

  const today = opts?.today ?? formatDateOnly(new Date())
  const now = opts?.now ?? new Date(`${today}T00:00:00.000Z`)
  let seq = 0
  const newId = opts?.newId ?? (() => `fmem_${++seq}`)
  const isUserBookable = opts?.isUserBookable ?? (() => true)
  const getHomeRunFacts =
    opts?.getHomeRunFacts ?? (() => ({ allow: false, freeKm: 0 }))

  const deps = (): FleetMemoryDeps => ({
    today,
    now,
    newId,
    isUserBookable,
    getHomeRunFacts,
  })

  return {
    bag,
    seedStation(station: FleetStationRecord) {
      bag.stations.set(station.id, station)
    },
    seedVehicle(vehicle: FleetVehicleRecord) {
      bag.vehicles.set(vehicle.id, vehicle)
    },
    seedShiftType(type: FleetShiftTypeRecord) {
      bag.shiftTypes.set(type.id, type)
    },
    seedAccess(vehicleId: string, userId: string, access: FleetVehicleAccessKind) {
      let map = bag.access.get(vehicleId)
      if (!map) {
        map = new Map()
        bag.access.set(vehicleId, map)
      }
      map.set(userId, access)
    },
    seedLeave(leave: FleetLeaveRecord) {
      bag.leave.set(leaveKey(leave.userId, leave.date), leave)
    },
    seedHoliday(holiday: FleetHolidayRecord) {
      bag.holidays.set(holiday.id, holiday)
    },
    seedRentalCompany(company: FleetRentalCompanyRecord) {
      bag.rentalCompanies.set(company.id, company)
    },
    seedRental(rental: FleetRentalRecord) {
      bag.rentals.set(rentalKey(rental.vehicleId, rental.date), rental)
    },
    seedHomeRunClaim(claim: FleetHomeRunClaimRecord) {
      bag.homeRunClaims.set(claim.id, claim)
    },
    shiftCount() {
      return bag.shifts.size
    },
    getShift(id: string) {
      return bag.shifts.get(id) ?? null
    },
    listShifts() {
      return [...bag.shifts.values()]
    },
    getLeave(userId: string, date: string) {
      return bag.leave.get(leaveKey(userId, date)) ?? null
    },
    listHolidays() {
      return [...bag.holidays.values()]
    },
    getRental(vehicleId: string, date: string) {
      return bag.rentals.get(rentalKey(vehicleId, date)) ?? null
    },
    getHomeRunClaim(id: string) {
      return bag.homeRunClaims.get(id) ?? null
    },
    getHomeRunClaimForShift(shiftId: string) {
      return [...bag.homeRunClaims.values()].find((c) => c.shiftId === shiftId) ?? null
    },
    homeRunClaimCount() {
      return bag.homeRunClaims.size
    },
    coverageDates(dates: readonly string[]) {
      return filterCoverageDates(dates, [...bag.holidays.values()])
    },
    createLeave(input: { userId: string; date: string }) {
      const decision = decideCreateLeave({
        ...input,
        existing: [...bag.leave.values()],
        newId,
        nowIso: now.toISOString(),
      })
      if (!decision.ok) return decision
      bag.leave.set(leaveKey(decision.leave.userId, decision.leave.date), decision.leave)
      return decision
    },
    createRentalCompany(input: { name: string; published?: boolean }) {
      const decision = decideCreateRentalCompany({
        ...input,
        newId,
        nowIso: now.toISOString(),
      })
      if (!decision.ok) return decision
      bag.rentalCompanies.set(decision.company.id, decision.company)
      return decision
    },
    createRental(input: {
      vehicleId: string
      companyId: string
      date: string
      label?: string
      note?: string
    }) {
      const decision = decideCreateRental({
        ...input,
        existing: [...bag.rentals.values()],
        newId,
        nowIso: now.toISOString(),
      })
      if (!decision.ok) return decision
      bag.rentals.set(
        rentalKey(decision.rental.vehicleId, decision.rental.date),
        decision.rental,
      )
      return decision
    },
    book(input: FleetBookInput) {
      return applyBookShift(bag, input, deps())
    },
    cancel(input: FleetCancelInput) {
      return applyCancelShift(bag, input, { today })
    },
    reject(input: { shiftId: string }) {
      return applyRejectShift(bag, input)
    },
    approve(input: FleetApproveInput) {
      return applyApproveShift(bag, input, deps())
    },
    reassign(input: FleetReassignInput) {
      return applyReassignShift(bag, input, deps())
    },
    createHomeRunClaim(input: {
      shiftId: string
      tookUserId: string
      returnUserId: string
      returnDate: string
      leg1Km: number
      leg2Km: number
    }) {
      return applyCreateHomeRunClaim(bag, input, deps())
    },
    approveHomeRunClaim(input: { claimId: string; freeKm?: number; rate?: number }) {
      return applyApproveHomeRunClaim(bag, input, { now })
    },
    denyHomeRunClaim(input: { claimId: string }) {
      return applyDenyHomeRunClaim(bag, input, { now })
    },
  }
}

export { newShiftId }
