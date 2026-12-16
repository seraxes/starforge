/**
 * product:fleet persistence (slices 2–3).
 * Book / approve ask Onboarding’s public door for bookable — never its store.
 * Home-run reads identity facts via the same door. Leave / rental / holiday
 * rows feed bookShift.
 */

import 'server-only'

import { and, asc, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'

import {
  decideApproveHomeRunClaim,
  decideCreateHoliday,
  decideCreateHomeRunClaim,
  decideCreateLeave,
  decideCreateRental,
  decideCreateRentalCompany,
  decideDenyHomeRunClaim,
  isHolidayDate,
  isHolidayKind,
  isHomeRunClaimStatus,
  planEasterHolidaySeed,
  shiftStatusDeletesHomeRunClaim,
} from './ops-rules'
import {
  decideApproveShift,
  decideBookShift,
  decideCancelShift,
  decideReassignShift,
  formatDateOnly,
  isFleetShiftStatus,
} from './shift-rules'
import { planShiftTypeSeed } from './shift-types-seed'
import {
  sfFleetHolidays,
  sfFleetHomeRunClaims,
  sfFleetLeave,
  sfFleetOwnVehicle,
  sfFleetOwnVehicleManagers,
  sfFleetRentalCompanies,
  sfFleetRentals,
  sfFleetShiftTypes,
  sfFleetShifts,
  sfFleetStationContacts,
  sfFleetStations,
  sfFleetVehicleAccess,
  sfFleetVehicleManagers,
  sfFleetVehicles,
} from '@/modules/fleet/schema'
import type {
  FleetCarForPerson,
  FleetHolidayRecord,
  FleetHomeRunClaimMutationResult,
  FleetHomeRunClaimRecord,
  FleetLeaveRecord,
  FleetMutationResult,
  FleetOwnVehicleManagerRecord,
  FleetOwnVehicleRecord,
  FleetRentalCompanyRecord,
  FleetRentalRecord,
  FleetShiftRecord,
  FleetShiftTypeRecord,
  FleetStationContact,
  FleetStationContactRole,
  FleetStationRecord,
  FleetVehicleAccessKind,
  FleetVehicleAccessRecord,
  FleetVehicleManagerRecord,
  FleetVehicleRecord,
  FleetVehicleStatus,
} from './types'
import {
  isAccessKind,
  isContactRole,
  isVehicleStatus,
  validateStationFields,
  validateVehicleFields,
  type StationFieldInput,
  type VehicleFieldInput,
} from './vehicle-rules'

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '')}`
}

function mapStationContact(
  row: typeof sfFleetStationContacts.$inferSelect,
): FleetStationContact | null {
  const role = (row.role ?? '').trim()
  if (!isContactRole(role)) return null
  return {
    id: row.id,
    stationId: (row.stationId ?? '').trim(),
    role,
    name: (row.name ?? '').trim(),
    phone: (row.phone ?? '').trim(),
    email: (row.email ?? '').trim(),
  }
}

function mapStation(
  row: typeof sfFleetStations.$inferSelect,
  contacts: FleetStationContact[],
): FleetStationRecord {
  return {
    id: row.id,
    shortName: (row.shortName ?? '').trim(),
    title: (row.title ?? '').trim(),
    address: (row.address ?? '').trim(),
    published: row.published === true,
    sortOrder:
      typeof row.sortOrder === 'number' && Number.isFinite(row.sortOrder)
        ? Math.floor(row.sortOrder)
        : 0,
    contacts,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function mapShiftType(row: typeof sfFleetShiftTypes.$inferSelect): FleetShiftTypeRecord {
  return {
    id: row.id,
    key: (row.key ?? '').trim(),
    label: (row.label ?? '').trim(),
    managerOnly: row.managerOnly === true,
    enabled: row.enabled !== false,
    sortOrder:
      typeof row.sortOrder === 'number' && Number.isFinite(row.sortOrder)
        ? Math.floor(row.sortOrder)
        : 0,
  }
}

function mapVehicle(row: typeof sfFleetVehicles.$inferSelect): FleetVehicleRecord | null {
  const status = (row.status ?? '').trim()
  if (!isVehicleStatus(status)) return null
  return {
    id: row.id,
    stationId: (row.stationId ?? '').trim(),
    plate: (row.plate ?? '').trim(),
    make: (row.make ?? '').trim(),
    model: (row.model ?? '').trim(),
    vin: (row.vin ?? '').trim(),
    releaseDate: (row.releaseDate ?? '').trim(),
    notes: (row.notes ?? '').trim(),
    status,
    phoneLabel: (row.phoneLabel ?? '').trim(),
    phoneLastFour: (row.phoneLastFour ?? '').trim(),
    fuelCardLabel: (row.fuelCardLabel ?? '').trim(),
    fuelCardLastFour: (row.fuelCardLastFour ?? '').trim(),
    registrationMediaId: (row.registrationMediaId ?? '').trim(),
    insuranceMediaId: (row.insuranceMediaId ?? '').trim(),
    coordinatorUserId: (row.coordinatorUserId ?? '').trim(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function mapShift(row: typeof sfFleetShifts.$inferSelect): FleetShiftRecord | null {
  const status = (row.status ?? '').trim()
  if (!isFleetShiftStatus(status)) return null
  const access = (row.access ?? '').trim()
  if (!isAccessKind(access)) return null
  return {
    id: row.id,
    date: (row.date ?? '').trim(),
    vehicleId: (row.vehicleId ?? '').trim(),
    stationId: (row.stationId ?? '').trim(),
    driverUserId: (row.driverUserId ?? '').trim(),
    shiftTypeKey: (row.shiftTypeKey ?? '').trim(),
    status,
    access,
    requestedStart: (row.requestedStart ?? '').trim(),
    confirmedStart: (row.confirmedStart ?? '').trim(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: (row.createdBy ?? '').trim(),
  }
}

/**
 * Advanced must not static-import advanced — load Onboarding through the Core
 * door slot (`loadModuleDoor('onboarding-api-server')`). Same pattern as
 * Onboarding → Documents. Pack off / missing door → not bookable / home-run deny.
 */
type OnboardingFleetDoor = {
  isOnboardingUserBookable: (
    userId: string,
  ) => Promise<{ ok: true; value: boolean } | { ok: false; reason: 'disabled' }>
  getOnboardingIdentityFacts: (
    userId: string,
  ) => Promise<
    | {
        ok: true
        value: {
          homeRunAllow: boolean
          homeRunFreeKm: number
        } | null
      }
    | { ok: false; reason: 'disabled' }
  >
}

async function loadOnboardingFleetDoor(): Promise<OnboardingFleetDoor | null> {
  try {
    const { loadModuleDoor } = await import('@/generated/module-registry.server')
    const door = await loadModuleDoor('onboarding-api-server')
    if (!door || typeof door.isOnboardingUserBookable !== 'function') return null
    return door as unknown as OnboardingFleetDoor
  } catch {
    return null
  }
}

async function resolveBookable(userId: string): Promise<boolean> {
  const id = userId.trim()
  if (!id) return false
  try {
    const door = await loadOnboardingFleetDoor()
    if (!door) return false
    const result = await door.isOnboardingUserBookable(id)
    return result.ok === true && result.value === true
  } catch {
    return false
  }
}

async function resolveHomeRunFacts(
  userId: string,
): Promise<{ allow: boolean; freeKm: number }> {
  const id = userId.trim()
  if (!id) return { allow: false, freeKm: 0 }
  try {
    const door = await loadOnboardingFleetDoor()
    if (!door || typeof door.getOnboardingIdentityFacts !== 'function') {
      return { allow: false, freeKm: 0 }
    }
    const result = await door.getOnboardingIdentityFacts(id)
    if (result.ok !== true || !result.value) return { allow: false, freeKm: 0 }
    return {
      allow: result.value.homeRunAllow === true,
      freeKm:
        typeof result.value.homeRunFreeKm === 'number' &&
        Number.isFinite(result.value.homeRunFreeKm)
          ? Math.floor(result.value.homeRunFreeKm)
          : 0,
    }
  } catch {
    return { allow: false, freeKm: 0 }
  }
}

// ── Stations ───────────────────────────────────────────────────────────────

export async function listStationsInStore(opts?: {
  publishedOnly?: boolean
}): Promise<FleetStationRecord[]> {
  const rows = await db
    .select()
    .from(sfFleetStations)
    .orderBy(asc(sfFleetStations.sortOrder), asc(sfFleetStations.shortName))
  const filtered = opts?.publishedOnly ? rows.filter((r) => r.published === true) : rows
  const contacts = await db.select().from(sfFleetStationContacts)
  const byStation = new Map<string, FleetStationContact[]>()
  for (const c of contacts) {
    const mapped = mapStationContact(c)
    if (!mapped) continue
    const list = byStation.get(mapped.stationId) ?? []
    list.push(mapped)
    byStation.set(mapped.stationId, list)
  }
  return filtered.map((row) => mapStation(row, byStation.get(row.id) ?? []))
}

export async function getStationInStore(stationId: string): Promise<FleetStationRecord | null> {
  const id = stationId.trim()
  if (!id) return null
  const rows = await db.select().from(sfFleetStations).where(eq(sfFleetStations.id, id)).limit(1)
  const row = rows[0]
  if (!row) return null
  const contacts = await db
    .select()
    .from(sfFleetStationContacts)
    .where(eq(sfFleetStationContacts.stationId, id))
  return mapStation(
    row,
    contacts.map(mapStationContact).filter((c): c is FleetStationContact => Boolean(c)),
  )
}

export async function createStationInStore(
  input: StationFieldInput & {
    contacts?: Array<{
      role: string
      name?: string
      phone?: string
      email?: string
    }>
  },
): Promise<{ ok: true; station: FleetStationRecord } | { ok: false; error: string }> {
  const parsed = validateStationFields(input)
  if (!parsed.ok) return parsed
  const id = newId('fstation')
  const now = new Date()
  await db.insert(sfFleetStations).values({
    id,
    shortName: parsed.values.shortName,
    title: parsed.values.title,
    address: parsed.values.address,
    published: parsed.values.published,
    sortOrder: parsed.values.sortOrder,
    createdAt: now,
    updatedAt: now,
  })
  const contacts: FleetStationContact[] = []
  for (const c of input.contacts ?? []) {
    const role = String(c.role ?? '').trim()
    if (!isContactRole(role)) continue
    const contactId = newId('fcontact')
    await db.insert(sfFleetStationContacts).values({
      id: contactId,
      stationId: id,
      role,
      name: String(c.name ?? '').trim(),
      phone: String(c.phone ?? '').trim(),
      email: String(c.email ?? '').trim(),
    })
    contacts.push({
      id: contactId,
      stationId: id,
      role: role as FleetStationContactRole,
      name: String(c.name ?? '').trim(),
      phone: String(c.phone ?? '').trim(),
      email: String(c.email ?? '').trim(),
    })
  }
  const station = await getStationInStore(id)
  if (!station) return { ok: false, error: 'Station create failed.' }
  return { ok: true, station }
}

// ── Shift types ────────────────────────────────────────────────────────────

export async function listShiftTypesInStore(): Promise<FleetShiftTypeRecord[]> {
  const rows = await db
    .select()
    .from(sfFleetShiftTypes)
    .orderBy(asc(sfFleetShiftTypes.sortOrder), asc(sfFleetShiftTypes.key))
  return rows.map(mapShiftType)
}

export async function ensureSeededShiftTypes(): Promise<FleetShiftTypeRecord[]> {
  const existing = await listShiftTypesInStore()
  const plan = planShiftTypeSeed(existing.map((r) => r.key))
  const now = new Date()
  for (const seed of plan.inserts) {
    await db.insert(sfFleetShiftTypes).values({
      id: seed.id,
      key: seed.key,
      label: seed.label,
      managerOnly: seed.managerOnly,
      enabled: true,
      sortOrder: seed.sortOrder,
      createdAt: now,
      updatedAt: now,
    })
  }
  return listShiftTypesInStore()
}

async function findShiftTypeByKey(key: string): Promise<FleetShiftTypeRecord | null> {
  const k = key.trim()
  if (!k) return null
  const rows = await db
    .select()
    .from(sfFleetShiftTypes)
    .where(eq(sfFleetShiftTypes.key, k))
    .limit(1)
  const row = rows[0]
  return row ? mapShiftType(row) : null
}

// ── Vehicles ───────────────────────────────────────────────────────────────

export async function listVehiclesInStore(): Promise<FleetVehicleRecord[]> {
  const rows = await db
    .select()
    .from(sfFleetVehicles)
    .orderBy(asc(sfFleetVehicles.plate))
  return rows.map(mapVehicle).filter((v): v is FleetVehicleRecord => Boolean(v))
}

export async function getVehicleInStore(vehicleId: string): Promise<FleetVehicleRecord | null> {
  const id = vehicleId.trim()
  if (!id) return null
  const rows = await db.select().from(sfFleetVehicles).where(eq(sfFleetVehicles.id, id)).limit(1)
  const row = rows[0]
  return row ? mapVehicle(row) : null
}

export async function createVehicleInStore(
  input: VehicleFieldInput,
): Promise<{ ok: true; vehicle: FleetVehicleRecord } | { ok: false; error: string }> {
  const parsed = validateVehicleFields(input)
  if (!parsed.ok) return parsed
  const station = await getStationInStore(parsed.values.stationId)
  if (!station) return { ok: false, error: 'Station not found.' }
  const id = newId('fveh')
  const now = new Date()
  await db.insert(sfFleetVehicles).values({
    id,
    stationId: parsed.values.stationId,
    plate: parsed.values.plate,
    make: parsed.values.make,
    model: parsed.values.model,
    vin: parsed.values.vin,
    releaseDate: parsed.values.releaseDate,
    notes: parsed.values.notes,
    status: parsed.values.status,
    phoneLabel: parsed.values.phoneLabel,
    phoneLastFour: parsed.values.phoneLastFour,
    fuelCardLabel: parsed.values.fuelCardLabel,
    fuelCardLastFour: parsed.values.fuelCardLastFour,
    registrationMediaId: parsed.values.registrationMediaId,
    insuranceMediaId: parsed.values.insuranceMediaId,
    coordinatorUserId: parsed.values.coordinatorUserId,
    createdAt: now,
    updatedAt: now,
  })
  const vehicle = await getVehicleInStore(id)
  if (!vehicle) return { ok: false, error: 'Vehicle create failed.' }
  return { ok: true, vehicle }
}

export async function listVehicleAccessInStore(
  vehicleId: string,
): Promise<FleetVehicleAccessRecord[]> {
  const id = vehicleId.trim()
  if (!id) return []
  const rows = await db
    .select()
    .from(sfFleetVehicleAccess)
    .where(eq(sfFleetVehicleAccess.vehicleId, id))
  return rows
    .map((row) => {
      const access = (row.access ?? '').trim()
      if (!isAccessKind(access)) return null
      return {
        id: row.id,
        vehicleId: (row.vehicleId ?? '').trim(),
        userId: (row.userId ?? '').trim(),
        access,
      }
    })
    .filter((r): r is FleetVehicleAccessRecord => Boolean(r))
}

export async function setVehicleAccessInStore(input: {
  vehicleId: string
  userId: string
  access: string
}): Promise<{ ok: true; row: FleetVehicleAccessRecord } | { ok: false; error: string }> {
  const vehicleId = input.vehicleId.trim()
  const userId = input.userId.trim()
  const access = input.access.trim()
  if (!vehicleId || !userId) return { ok: false, error: 'Vehicle and user are required.' }
  if (!isAccessKind(access)) return { ok: false, error: 'Access must be priority or secondary.' }
  const vehicle = await getVehicleInStore(vehicleId)
  if (!vehicle) return { ok: false, error: 'Vehicle not found.' }

  const existing = await db
    .select()
    .from(sfFleetVehicleAccess)
    .where(
      and(
        eq(sfFleetVehicleAccess.vehicleId, vehicleId),
        eq(sfFleetVehicleAccess.userId, userId),
      ),
    )
    .limit(1)
  if (existing[0]) {
    await db
      .update(sfFleetVehicleAccess)
      .set({ access })
      .where(eq(sfFleetVehicleAccess.id, existing[0].id))
    return {
      ok: true,
      row: { id: existing[0].id, vehicleId, userId, access },
    }
  }
  const id = newId('faccess')
  await db.insert(sfFleetVehicleAccess).values({ id, vehicleId, userId, access })
  return { ok: true, row: { id, vehicleId, userId, access } }
}

export async function listVehicleManagersInStore(
  vehicleId: string,
): Promise<FleetVehicleManagerRecord[]> {
  const id = vehicleId.trim()
  if (!id) return []
  const rows = await db
    .select()
    .from(sfFleetVehicleManagers)
    .where(eq(sfFleetVehicleManagers.vehicleId, id))
  return rows.map((row) => ({
    id: row.id,
    vehicleId: (row.vehicleId ?? '').trim(),
    userId: (row.userId ?? '').trim(),
    name: (row.name ?? '').trim(),
    phone: (row.phone ?? '').trim(),
    email: (row.email ?? '').trim(),
  }))
}

export async function listCarsForPersonInStore(userId: string): Promise<FleetCarForPerson[]> {
  const id = userId.trim()
  if (!id) return []
  const accessRows = await db
    .select()
    .from(sfFleetVehicleAccess)
    .where(eq(sfFleetVehicleAccess.userId, id))
  const out: FleetCarForPerson[] = []
  for (const row of accessRows) {
    const access = (row.access ?? '').trim()
    if (!isAccessKind(access)) continue
    const vehicle = await getVehicleInStore(row.vehicleId)
    if (!vehicle) continue
    out.push({
      vehicleId: vehicle.id,
      plate: vehicle.plate,
      stationId: vehicle.stationId,
      access,
      status: vehicle.status as FleetVehicleStatus,
    })
  }
  return out
}

// ── Own vehicle ────────────────────────────────────────────────────────────

const OWN_VEHICLE_ID = 'own'

export async function getOwnVehicleInStore(): Promise<{
  own: FleetOwnVehicleRecord
  managers: FleetOwnVehicleManagerRecord[]
} | null> {
  const rows = await db
    .select()
    .from(sfFleetOwnVehicle)
    .where(eq(sfFleetOwnVehicle.id, OWN_VEHICLE_ID))
    .limit(1)
  let own = rows[0]
  if (!own) {
    const now = new Date()
    await db.insert(sfFleetOwnVehicle).values({
      id: OWN_VEHICLE_ID,
      coordinatorUserId: '',
      updatedAt: now,
    })
    own = {
      id: OWN_VEHICLE_ID,
      coordinatorUserId: '',
      updatedAt: now,
    }
  }
  const managers = await db.select().from(sfFleetOwnVehicleManagers)
  return {
    own: {
      id: own.id,
      coordinatorUserId: (own.coordinatorUserId ?? '').trim(),
      updatedAt: own.updatedAt.toISOString(),
    },
    managers: managers.map((m) => ({
      id: m.id,
      userId: (m.userId ?? '').trim(),
      name: (m.name ?? '').trim(),
      phone: (m.phone ?? '').trim(),
      email: (m.email ?? '').trim(),
    })),
  }
}

// ── Shifts ─────────────────────────────────────────────────────────────────

export async function listShiftsInStore(filter?: {
  date?: string
  vehicleId?: string
  driverUserId?: string
}): Promise<FleetShiftRecord[]> {
  const rows = await db.select().from(sfFleetShifts).orderBy(asc(sfFleetShifts.date))
  return rows
    .map(mapShift)
    .filter((s): s is FleetShiftRecord => Boolean(s))
    .filter((s) => {
      if (filter?.date && s.date !== filter.date.trim()) return false
      if (filter?.vehicleId != null && s.vehicleId !== filter.vehicleId.trim()) return false
      if (filter?.driverUserId && s.driverUserId !== filter.driverUserId.trim()) return false
      return true
    })
}

export async function getShiftInStore(shiftId: string): Promise<FleetShiftRecord | null> {
  const id = shiftId.trim()
  if (!id) return null
  const rows = await db.select().from(sfFleetShifts).where(eq(sfFleetShifts.id, id)).limit(1)
  const row = rows[0]
  return row ? mapShift(row) : null
}

async function persistShift(shift: FleetShiftRecord, mode: 'insert' | 'update') {
  const values = {
    id: shift.id,
    date: shift.date,
    vehicleId: shift.vehicleId,
    stationId: shift.stationId,
    driverUserId: shift.driverUserId,
    shiftTypeKey: shift.shiftTypeKey,
    status: shift.status,
    access: shift.access,
    requestedStart: shift.requestedStart,
    confirmedStart: shift.confirmedStart,
    createdAt: new Date(shift.createdAt),
    updatedAt: new Date(shift.updatedAt),
    createdBy: shift.createdBy,
  }
  if (mode === 'insert') {
    await db.insert(sfFleetShifts).values(values)
  } else {
    await db
      .update(sfFleetShifts)
      .set({
        date: values.date,
        vehicleId: values.vehicleId,
        stationId: values.stationId,
        driverUserId: values.driverUserId,
        shiftTypeKey: values.shiftTypeKey,
        status: values.status,
        access: values.access,
        requestedStart: values.requestedStart,
        confirmedStart: values.confirmedStart,
        updatedAt: values.updatedAt,
        createdBy: values.createdBy,
      })
      .where(eq(sfFleetShifts.id, shift.id))
  }
}

export type BookShiftStoreInput = {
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
  /** Injected for tests; production uses formatDateOnly(new Date()). */
  today?: string
  now?: Date
}

export async function bookShiftInStore(input: BookShiftStoreInput): Promise<FleetMutationResult> {
  await ensureSeededShiftTypes()
  await ensureSeededEasterHolidays()
  const isBookable = await resolveBookable(input.driverUserId)
  const isOwn = !String(input.vehicleId ?? '').trim()
  const station = await getStationInStore(input.stationId)
  const shiftType = await findShiftTypeByKey(input.shiftTypeKey)
  const today = input.today ?? formatDateOnly(new Date())
  const now = input.now ?? new Date()

  const vehicleDay = await listShiftsInStore({
    date: input.date,
    vehicleId: isOwn ? '' : input.vehicleId,
  })
  const driverDay = await listShiftsInStore({
    date: input.date,
    driverUserId: input.driverUserId,
  })

  let driverVehicleAccess: FleetVehicleAccessKind | null = null
  if (!isOwn) {
    const accessRows = await listVehicleAccessInStore(input.vehicleId)
    const mine = accessRows.find((row) => row.userId === input.driverUserId.trim())
    driverVehicleAccess = mine?.access ?? null
  }

  const onLeave = await hasLeaveInStore(input.driverUserId, input.date)
  const isRented = isOwn ? false : await hasRentalInStore(input.vehicleId, input.date)
  const holidays = await listHolidaysInStore()
  const holiday = isHolidayDate(input.date, holidays)

  const decision = decideBookShift({
    today,
    now,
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
    vehicleDayShifts: vehicleDay,
    driverDayShifts: driverDay,
    isOwnVehicle: isOwn,
    stationPublished: station?.published === true,
    driverVehicleAccess,
    newId: () => newId('fshift'),
  })
  if (!decision.ok) return decision

  let resultShift: FleetShiftRecord | null = null
  for (const write of decision.writes) {
    if (write.kind === 'insert') {
      await persistShift(write.shift, 'insert')
      resultShift = write.shift
    } else if (write.kind === 'reject') {
      await persistShift(write.shift, 'update')
      await deleteHomeRunClaimForShiftInStore(write.shift.id)
    } else if (write.kind === 'insert_after_rejects') {
      for (const rejected of write.rejects) {
        await persistShift(rejected, 'update')
        await deleteHomeRunClaimForShiftInStore(rejected.id)
      }
      await persistShift(write.shift, 'insert')
      resultShift = write.shift
    }
  }
  if (!resultShift) return { ok: false, error: 'Book failed.' }
  return { ok: true, shift: resultShift }
}

export async function cancelShiftInStore(input: {
  shiftId: string
  actorUserId: string
  isStaff: boolean
  today?: string
}): Promise<FleetMutationResult> {
  const current = await getShiftInStore(input.shiftId)
  if (!current) return { ok: false, error: 'Shift not found.' }
  const decision = decideCancelShift({
    today: input.today ?? formatDateOnly(new Date()),
    shift: current,
    isDriver: input.actorUserId.trim() === current.driverUserId,
    isStaff: input.isStaff,
  })
  if (!decision.ok) return decision
  await persistShift(decision.shift, 'update')
  if (shiftStatusDeletesHomeRunClaim(decision.shift.status)) {
    await deleteHomeRunClaimForShiftInStore(decision.shift.id)
  }
  return { ok: true, shift: decision.shift }
}

/** Staff reject → rejected. Deletes home-run claim. */
export async function rejectShiftInStore(input: {
  shiftId: string
}): Promise<FleetMutationResult> {
  const current = await getShiftInStore(input.shiftId)
  if (!current) return { ok: false, error: 'Shift not found.' }
  if (
    current.status === 'rejected' ||
    current.status === 'cancelled' ||
    current.status === 'completed'
  ) {
    return { ok: false, error: 'Shift is already closed.' }
  }
  const shift: FleetShiftRecord = {
    ...current,
    status: 'rejected',
    updatedAt: new Date().toISOString(),
  }
  await persistShift(shift, 'update')
  await deleteHomeRunClaimForShiftInStore(shift.id)
  return { ok: true, shift }
}

export async function approveShiftInStore(input: {
  shiftId: string
}): Promise<FleetMutationResult> {
  const current = await getShiftInStore(input.shiftId)
  if (!current) return { ok: false, error: 'Shift not found.' }
  const isBookable = await resolveBookable(current.driverUserId)
  const decision = decideApproveShift({ shift: current, isBookable })
  if (!decision.ok) return decision
  await persistShift(decision.shift, 'update')
  return { ok: true, shift: decision.shift }
}

export async function reassignShiftInStore(input: {
  shiftId: string
  newDriverUserId: string
}): Promise<FleetMutationResult> {
  const current = await getShiftInStore(input.shiftId)
  if (!current) return { ok: false, error: 'Shift not found.' }
  const isBookable = await resolveBookable(input.newDriverUserId)
  const driverDay = await listShiftsInStore({
    date: current.date,
    driverUserId: input.newDriverUserId,
  })
  const decision = decideReassignShift({
    shift: current,
    newDriverUserId: input.newDriverUserId,
    isBookable,
    newDriverDayShifts: driverDay,
  })
  if (!decision.ok) return decision
  await persistShift(decision.shift, 'update')
  return { ok: true, shift: decision.shift }
}

// ── Leave / holidays / rentals / home-run (slice 3) ─────────────────────────

function mapLeave(row: typeof sfFleetLeave.$inferSelect): FleetLeaveRecord {
  return {
    id: row.id,
    userId: (row.userId ?? '').trim(),
    date: (row.date ?? '').trim(),
    createdAt: row.createdAt.toISOString(),
  }
}

function mapHoliday(row: typeof sfFleetHolidays.$inferSelect): FleetHolidayRecord | null {
  const kind = (row.kind ?? '').trim()
  if (!isHolidayKind(kind)) return null
  return {
    id: row.id,
    kind,
    month:
      typeof row.month === 'number' && Number.isFinite(row.month) ? Math.floor(row.month) : 0,
    day: typeof row.day === 'number' && Number.isFinite(row.day) ? Math.floor(row.day) : 0,
    onceDate: (row.onceDate ?? '').trim(),
    easterOffset:
      typeof row.easterOffset === 'number' && Number.isFinite(row.easterOffset)
        ? Math.floor(row.easterOffset)
        : 0,
    label: (row.label ?? '').trim(),
    createdAt: row.createdAt.toISOString(),
  }
}

function mapRentalCompany(
  row: typeof sfFleetRentalCompanies.$inferSelect,
): FleetRentalCompanyRecord {
  return {
    id: row.id,
    name: (row.name ?? '').trim(),
    published: row.published === true,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function mapRental(row: typeof sfFleetRentals.$inferSelect): FleetRentalRecord {
  return {
    id: row.id,
    vehicleId: (row.vehicleId ?? '').trim(),
    companyId: (row.companyId ?? '').trim(),
    date: (row.date ?? '').trim(),
    label: (row.label ?? '').trim(),
    note: (row.note ?? '').trim(),
    createdAt: row.createdAt.toISOString(),
  }
}

function mapHomeRunClaim(
  row: typeof sfFleetHomeRunClaims.$inferSelect,
): FleetHomeRunClaimRecord | null {
  const status = (row.status ?? '').trim()
  if (!isHomeRunClaimStatus(status)) return null
  const num = (v: number | null | undefined) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : 0
  return {
    id: row.id,
    shiftId: (row.shiftId ?? '').trim(),
    tookUserId: (row.tookUserId ?? '').trim(),
    returnUserId: (row.returnUserId ?? '').trim(),
    returnDate: (row.returnDate ?? '').trim(),
    leg1Km: num(row.leg1Km),
    leg1FreeKm: num(row.leg1FreeKm),
    leg1Rate: num(row.leg1Rate),
    leg1Amount: num(row.leg1Amount),
    leg2Km: num(row.leg2Km),
    leg2FreeKm: num(row.leg2FreeKm),
    leg2Rate: num(row.leg2Rate),
    leg2Amount: num(row.leg2Amount),
    status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function listLeaveInStore(): Promise<FleetLeaveRecord[]> {
  const rows = await db.select().from(sfFleetLeave).orderBy(asc(sfFleetLeave.date))
  return rows.map(mapLeave)
}

export async function hasLeaveInStore(userId: string, date: string): Promise<boolean> {
  const uid = userId.trim()
  const d = date.trim()
  if (!uid || !d) return false
  const rows = await db
    .select()
    .from(sfFleetLeave)
    .where(and(eq(sfFleetLeave.userId, uid), eq(sfFleetLeave.date, d)))
    .limit(1)
  return Boolean(rows[0])
}

export async function createLeaveInStore(input: {
  userId: string
  date: string
}): Promise<{ ok: true; leave: FleetLeaveRecord } | { ok: false; error: string }> {
  const existing = await listLeaveInStore()
  const decision = decideCreateLeave({
    userId: input.userId,
    date: input.date,
    existing,
    newId: () => newId('fleave'),
  })
  if (!decision.ok) return decision
  await db.insert(sfFleetLeave).values({
    id: decision.leave.id,
    userId: decision.leave.userId,
    date: decision.leave.date,
    createdAt: new Date(decision.leave.createdAt),
  })
  return decision
}

export async function listHolidaysInStore(): Promise<FleetHolidayRecord[]> {
  const rows = await db.select().from(sfFleetHolidays).orderBy(asc(sfFleetHolidays.kind))
  return rows.map(mapHoliday).filter((h): h is FleetHolidayRecord => Boolean(h))
}

export async function ensureSeededEasterHolidays(): Promise<FleetHolidayRecord[]> {
  const existing = await listHolidaysInStore()
  const plan = planEasterHolidaySeed(existing)
  const now = new Date()
  for (const seed of plan) {
    await db.insert(sfFleetHolidays).values({
      id: seed.id,
      kind: 'easter',
      month: 0,
      day: 0,
      onceDate: '',
      easterOffset: seed.offset,
      label: seed.label,
      createdAt: now,
    })
  }
  return listHolidaysInStore()
}

export async function createHolidayInStore(input: {
  kind: string
  month?: number
  day?: number
  onceDate?: string
  easterOffset?: number
  label?: string
}): Promise<{ ok: true; holiday: FleetHolidayRecord } | { ok: false; error: string }> {
  const decision = decideCreateHoliday({
    ...input,
    newId: () => newId('fholiday'),
  })
  if (!decision.ok) return decision
  await db.insert(sfFleetHolidays).values({
    id: decision.holiday.id,
    kind: decision.holiday.kind,
    month: decision.holiday.month,
    day: decision.holiday.day,
    onceDate: decision.holiday.onceDate,
    easterOffset: decision.holiday.easterOffset,
    label: decision.holiday.label,
    createdAt: new Date(decision.holiday.createdAt),
  })
  return decision
}

export async function listRentalCompaniesInStore(): Promise<FleetRentalCompanyRecord[]> {
  const rows = await db
    .select()
    .from(sfFleetRentalCompanies)
    .orderBy(asc(sfFleetRentalCompanies.name))
  return rows.map(mapRentalCompany)
}

export async function createRentalCompanyInStore(input: {
  name: string
  published?: boolean
}): Promise<{ ok: true; company: FleetRentalCompanyRecord } | { ok: false; error: string }> {
  const decision = decideCreateRentalCompany({
    name: input.name,
    published: input.published,
    newId: () => newId('frco'),
  })
  if (!decision.ok) return decision
  await db.insert(sfFleetRentalCompanies).values({
    id: decision.company.id,
    name: decision.company.name,
    published: decision.company.published,
    createdAt: new Date(decision.company.createdAt),
    updatedAt: new Date(decision.company.updatedAt),
  })
  return decision
}

export async function listRentalsInStore(): Promise<FleetRentalRecord[]> {
  const rows = await db.select().from(sfFleetRentals).orderBy(asc(sfFleetRentals.date))
  return rows.map(mapRental)
}

export async function hasRentalInStore(vehicleId: string, date: string): Promise<boolean> {
  const vid = vehicleId.trim()
  const d = date.trim()
  if (!vid || !d) return false
  const rows = await db
    .select()
    .from(sfFleetRentals)
    .where(and(eq(sfFleetRentals.vehicleId, vid), eq(sfFleetRentals.date, d)))
    .limit(1)
  return Boolean(rows[0])
}

export async function createRentalInStore(input: {
  vehicleId: string
  companyId: string
  date: string
  label?: string
  note?: string
}): Promise<{ ok: true; rental: FleetRentalRecord } | { ok: false; error: string }> {
  const companyId = input.companyId.trim()
  if (companyId) {
    const companies = await listRentalCompaniesInStore()
    if (!companies.some((c) => c.id === companyId)) {
      return { ok: false, error: 'Rental company not found.' }
    }
  }
  const existing = await listRentalsInStore()
  const decision = decideCreateRental({
    ...input,
    existing,
    newId: () => newId('frent'),
  })
  if (!decision.ok) return decision
  await db.insert(sfFleetRentals).values({
    id: decision.rental.id,
    vehicleId: decision.rental.vehicleId,
    companyId: decision.rental.companyId,
    date: decision.rental.date,
    label: decision.rental.label,
    note: decision.rental.note,
    createdAt: new Date(decision.rental.createdAt),
  })
  return decision
}

export async function listHomeRunClaimsInStore(): Promise<FleetHomeRunClaimRecord[]> {
  const rows = await db
    .select()
    .from(sfFleetHomeRunClaims)
    .orderBy(asc(sfFleetHomeRunClaims.createdAt))
  return rows.map(mapHomeRunClaim).filter((c): c is FleetHomeRunClaimRecord => Boolean(c))
}

export async function getHomeRunClaimInStore(
  claimId: string,
): Promise<FleetHomeRunClaimRecord | null> {
  const id = claimId.trim()
  if (!id) return null
  const rows = await db
    .select()
    .from(sfFleetHomeRunClaims)
    .where(eq(sfFleetHomeRunClaims.id, id))
    .limit(1)
  const row = rows[0]
  return row ? mapHomeRunClaim(row) : null
}

export async function getHomeRunClaimForShiftInStore(
  shiftId: string,
): Promise<FleetHomeRunClaimRecord | null> {
  const id = shiftId.trim()
  if (!id) return null
  const rows = await db
    .select()
    .from(sfFleetHomeRunClaims)
    .where(eq(sfFleetHomeRunClaims.shiftId, id))
    .limit(1)
  const row = rows[0]
  return row ? mapHomeRunClaim(row) : null
}

async function persistHomeRunClaim(
  claim: FleetHomeRunClaimRecord,
  mode: 'insert' | 'update',
) {
  const values = {
    id: claim.id,
    shiftId: claim.shiftId,
    tookUserId: claim.tookUserId,
    returnUserId: claim.returnUserId,
    returnDate: claim.returnDate,
    leg1Km: claim.leg1Km,
    leg1FreeKm: claim.leg1FreeKm,
    leg1Rate: claim.leg1Rate,
    leg1Amount: claim.leg1Amount,
    leg2Km: claim.leg2Km,
    leg2FreeKm: claim.leg2FreeKm,
    leg2Rate: claim.leg2Rate,
    leg2Amount: claim.leg2Amount,
    status: claim.status,
    createdAt: new Date(claim.createdAt),
    updatedAt: new Date(claim.updatedAt),
  }
  if (mode === 'insert') {
    await db.insert(sfFleetHomeRunClaims).values(values)
  } else {
    await db
      .update(sfFleetHomeRunClaims)
      .set({
        tookUserId: values.tookUserId,
        returnUserId: values.returnUserId,
        returnDate: values.returnDate,
        leg1Km: values.leg1Km,
        leg1FreeKm: values.leg1FreeKm,
        leg1Rate: values.leg1Rate,
        leg1Amount: values.leg1Amount,
        leg2Km: values.leg2Km,
        leg2FreeKm: values.leg2FreeKm,
        leg2Rate: values.leg2Rate,
        leg2Amount: values.leg2Amount,
        status: values.status,
        updatedAt: values.updatedAt,
      })
      .where(eq(sfFleetHomeRunClaims.id, claim.id))
  }
}

export async function deleteHomeRunClaimForShiftInStore(shiftId: string): Promise<void> {
  const id = shiftId.trim()
  if (!id) return
  await db.delete(sfFleetHomeRunClaims).where(eq(sfFleetHomeRunClaims.shiftId, id))
}

export async function createHomeRunClaimInStore(input: {
  shiftId: string
  tookUserId: string
  returnUserId: string
  returnDate: string
  leg1Km: number
  leg2Km: number
}): Promise<FleetHomeRunClaimMutationResult> {
  const shift = await getShiftInStore(input.shiftId)
  const existing = shift ? await getHomeRunClaimForShiftInStore(shift.id) : null
  const facts = await resolveHomeRunFacts(shift?.driverUserId ?? '')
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
    newId: () => newId('fhr'),
  })
  if (!decision.ok) return decision
  await persistHomeRunClaim(decision.claim, 'insert')
  return decision
}

export async function approveHomeRunClaimInStore(input: {
  claimId: string
  freeKm?: number
  rate?: number
}): Promise<FleetHomeRunClaimMutationResult> {
  const current = await getHomeRunClaimInStore(input.claimId)
  const decision = decideApproveHomeRunClaim({
    claim: current,
    freeKm: input.freeKm,
    rate: input.rate,
  })
  if (!decision.ok) return decision
  await persistHomeRunClaim(decision.claim, 'update')
  return decision
}

export async function denyHomeRunClaimInStore(input: {
  claimId: string
}): Promise<FleetHomeRunClaimMutationResult> {
  const current = await getHomeRunClaimInStore(input.claimId)
  const decision = decideDenyHomeRunClaim({ claim: current })
  if (!decision.ok) return decision
  await persistHomeRunClaim(decision.claim, 'update')
  return decision
}
