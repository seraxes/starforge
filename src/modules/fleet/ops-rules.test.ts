import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  decideApproveHomeRunClaim,
  decideCreateHomeRunClaim,
  decideCreateLeave,
  decideCreateRental,
  decideCreateRentalCompany,
  easterSundayDateOnly,
  filterCoverageDates,
  holidayMatchesDate,
  homeRunLegAmount,
  planEasterHolidaySeed,
  SEEDED_EASTER_OFFSETS,
} from './ops-rules'
import { createFleetMemory } from './shift'
import { SEEDED_SHIFT_TYPES } from './shift-types-seed'
import type {
  FleetHolidayRecord,
  FleetShiftTypeRecord,
  FleetStationRecord,
  FleetVehicleRecord,
} from './types'

const TODAY = '2026-12-05'
const NOW = new Date('2026-12-05T00:00:00.000Z')

function driverTypes(): FleetShiftTypeRecord[] {
  return SEEDED_SHIFT_TYPES.map((s) => ({
    id: s.id,
    key: s.key,
    label: s.label,
    managerOnly: s.managerOnly,
    enabled: true,
    sortOrder: s.sortOrder,
  }))
}

function station(): FleetStationRecord {
  return {
    id: 'st_1',
    shortName: 'BUD',
    title: 'Budapest',
    address: 'Depot 1',
    published: true,
    sortOrder: 10,
    contacts: [],
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  }
}

function vehicle(): FleetVehicleRecord {
  return {
    id: 'veh_1',
    stationId: 'st_1',
    plate: 'ABC-123',
    make: 'Ford',
    model: 'Transit',
    vin: 'VIN1',
    releaseDate: '2024-01-01',
    notes: '',
    status: 'available',
    phoneLabel: 'Car phone',
    phoneLastFour: '1234',
    fuelCardLabel: 'Fuel',
    fuelCardLastFour: '5678',
    registrationMediaId: '',
    insuranceMediaId: '',
    coordinatorUserId: 'coord_1',
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  }
}

function seedMem(opts?: {
  bookable?: (userId: string) => boolean
  homeRun?: (userId: string) => { allow: boolean; freeKm: number }
}) {
  let idN = 0
  const mem = createFleetMemory({
    today: TODAY,
    now: NOW,
    newId: () => `id_${++idN}`,
    isUserBookable: opts?.bookable ?? (() => true),
    getHomeRunFacts: opts?.homeRun ?? (() => ({ allow: true, freeKm: 20 })),
  })
  mem.seedStation(station())
  mem.seedVehicle(vehicle())
  for (const t of driverTypes()) mem.seedShiftType(t)
  for (const userId of ['driver_1', 'driver_sec', 'driver_pri']) {
    mem.seedAccess('veh_1', userId, userId === 'driver_sec' ? 'secondary' : 'priority')
  }
  return mem
}

describe('fleet ops rules (slice 3)', () => {
  it('leave refuses a new occupying booking and leaves an existing shift in place', async () => {
    const mem = seedMem()
    const first = await mem.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(first.ok, true)
    if (!first.ok) return

    const leave = mem.createLeave({ userId: 'driver_1', date: '2026-12-21' })
    assert.equal(leave.ok, true)

    const second = mem.createLeave({ userId: 'driver_1', date: '2026-12-21' })
    assert.equal(second.ok, false)
    if (second.ok) return
    assert.match(second.error, /already exists/i)

    // Existing occupying shift stays.
    assert.equal(mem.getShift(first.shift.id)?.status, 'sent')

    const blocked = await mem.book({
      date: '2026-12-21',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(blocked.ok, false)
    if (blocked.ok) return
    assert.match(blocked.error, /leave/i)
    assert.equal(mem.getShift(first.shift.id)?.status, 'sent')

    const pure = decideCreateLeave({
      userId: 'driver_1',
      date: '2026-12-21',
      existing: leave.ok ? [leave.leave] : [],
      newId: () => 'x',
    })
    assert.equal(pure.ok, false)
  })

  it('holiday does not refuse create; coverage helper skips that date', async () => {
    const mem = seedMem()
    const holiday: FleetHolidayRecord = {
      id: 'h_once',
      kind: 'once',
      month: 0,
      day: 0,
      onceDate: '2026-12-25',
      easterOffset: 0,
      label: 'Christmas',
      createdAt: NOW.toISOString(),
    }
    mem.seedHoliday(holiday)

    const booked = await mem.book({
      date: '2026-12-25',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(booked.ok, true)
    if (!booked.ok) return
    assert.equal(booked.shift.status, 'sent')

    const covered = mem.coverageDates(['2026-12-24', '2026-12-25', '2026-12-26'])
    assert.deepEqual(covered, ['2026-12-24', '2026-12-26'])
    assert.equal(filterCoverageDates(['2026-12-25'], [holiday]).length, 0)

    // Easter seed plan does not rewrite existing offsets.
    const easter2026 = easterSundayDateOnly(2026)
    assert.equal(easter2026, '2026-04-05')
    const goodFriday: FleetHolidayRecord = {
      id: 'fholiday_easter_m2',
      kind: 'easter',
      month: 0,
      day: 0,
      onceDate: '',
      easterOffset: -2,
      label: 'Good Friday',
      createdAt: NOW.toISOString(),
    }
    assert.equal(holidayMatchesDate(goodFriday, '2026-04-03'), true)
    const plan = planEasterHolidaySeed([goodFriday])
    assert.equal(plan.some((p) => p.offset === -2), false)
    assert.equal(plan.length, SEEDED_EASTER_OFFSETS.length - 1)

    const annual: FleetHolidayRecord = {
      id: 'h_ann',
      kind: 'annual',
      month: 1,
      day: 1,
      onceDate: '',
      easterOffset: 0,
      label: 'New Year',
      createdAt: NOW.toISOString(),
    }
    assert.equal(holidayMatchesDate(annual, '2027-01-01'), true)
    assert.equal(holidayMatchesDate(annual, '2027-01-02'), false)
  })

  it('rental refuses booking for that vehicle and day; second rental refused', async () => {
    const mem = seedMem()
    const company = mem.createRentalCompany({ name: 'Acme Rentals', published: true })
    assert.equal(company.ok, true)
    if (!company.ok) return

    const emptyName = decideCreateRentalCompany({ name: '  ', newId: () => 'x' })
    assert.equal(emptyName.ok, false)

    const rental = mem.createRental({
      vehicleId: 'veh_1',
      companyId: company.company.id,
      date: '2026-12-22',
      label: 'Loan',
    })
    assert.equal(rental.ok, true)

    const dup = mem.createRental({
      vehicleId: 'veh_1',
      companyId: company.company.id,
      date: '2026-12-22',
    })
    assert.equal(dup.ok, false)
    if (dup.ok) return
    assert.match(dup.error, /already exists/i)

    const ownVehicle = decideCreateRental({
      vehicleId: '',
      companyId: company.company.id,
      date: '2026-12-22',
      existing: [],
      newId: () => 'x',
    })
    assert.equal(ownVehicle.ok, false)
    if (ownVehicle.ok) return
    assert.match(ownVehicle.error, /own vehicle/i)

    const blocked = await mem.book({
      date: '2026-12-22',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(blocked.ok, false)
    if (blocked.ok) return
    assert.match(blocked.error, /rented/i)
  })

  it('home-run claim refuses without allow, when Onboarding disabled, on secondary, and on duplicate', async () => {
    const denied = seedMem({
      homeRun: () => ({ allow: false, freeKm: 10 }),
    })
    const booked = await denied.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(booked.ok, true)
    if (!booked.ok) return

    const noAllow = await denied.createHomeRunClaim({
      shiftId: booked.shift.id,
      tookUserId: 'driver_1',
      returnUserId: 'driver_1',
      returnDate: '2026-12-20',
      leg1Km: 40,
      leg2Km: 30,
    })
    assert.equal(noAllow.ok, false)
    if (noAllow.ok) return
    assert.match(noAllow.error, /not allowed/i)
    assert.equal(denied.homeRunClaimCount(), 0)

    const disabled = seedMem({
      homeRun: () => ({ allow: false, freeKm: 0 }), // Onboarding off / disabled door
    })
    const booked2 = await disabled.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(booked2.ok, true)
    if (!booked2.ok) return
    const off = await disabled.createHomeRunClaim({
      shiftId: booked2.shift.id,
      tookUserId: 'driver_1',
      returnUserId: 'driver_1',
      returnDate: '2026-12-20',
      leg1Km: 10,
      leg2Km: 10,
    })
    assert.equal(off.ok, false)
    assert.equal(disabled.homeRunClaimCount(), 0)

    const mem = seedMem()
    const pending = await mem.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_sec',
      shiftTypeKey: '3tour',
      access: 'secondary',
      requestedStart: '05:00',
      createdBy: 'driver_sec',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(pending.ok, true)
    if (!pending.ok) return
    const secondary = await mem.createHomeRunClaim({
      shiftId: pending.shift.id,
      tookUserId: 'driver_sec',
      returnUserId: 'driver_sec',
      returnDate: '2026-12-20',
      leg1Km: 10,
      leg2Km: 10,
    })
    assert.equal(secondary.ok, false)
    if (secondary.ok) return
    assert.match(secondary.error, /priority/i)

    const okMem = seedMem({
      homeRun: () => ({ allow: true, freeKm: 20 }),
    })
    const pri = await okMem.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_pri',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_pri',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(pri.ok, true)
    if (!pri.ok) return
    const claim = await okMem.createHomeRunClaim({
      shiftId: pri.shift.id,
      tookUserId: 'driver_pri',
      returnUserId: 'helper',
      returnDate: '2026-12-20',
      leg1Km: 50,
      leg2Km: 10,
    })
    assert.equal(claim.ok, true)
    if (!claim.ok) return
    assert.equal(claim.claim.leg1Amount, homeRunLegAmount(50, 20, 120))
    assert.equal(claim.claim.leg2Amount, 0) // max(0, 10-20)*120

    const dup = await okMem.createHomeRunClaim({
      shiftId: pri.shift.id,
      tookUserId: 'driver_pri',
      returnUserId: 'helper',
      returnDate: '2026-12-20',
      leg1Km: 1,
      leg2Km: 1,
    })
    assert.equal(dup.ok, false)
    if (dup.ok) return
    assert.match(dup.error, /already exists/i)
  })

  it('approve snapshots km, free km, and rate; cancel or reject deletes the claim', async () => {
    assert.equal(homeRunLegAmount(50, 20, 120), 3600)
    assert.equal(homeRunLegAmount(10, 20, 120), 0)

    const mem = seedMem({
      homeRun: () => ({ allow: true, freeKm: 20 }),
    })
    const booked = await mem.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(booked.ok, true)
    if (!booked.ok) return

    const created = await mem.createHomeRunClaim({
      shiftId: booked.shift.id,
      tookUserId: 'driver_1',
      returnUserId: 'driver_1',
      returnDate: '2026-12-20',
      leg1Km: 50,
      leg2Km: 40,
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(created.claim.status, 'pending')
    assert.equal(created.claim.leg1Rate, 120)
    assert.equal(created.claim.leg1FreeKm, 20)

    const approved = mem.approveHomeRunClaim({
      claimId: created.claim.id,
      freeKm: 15,
      rate: 100,
    })
    assert.equal(approved.ok, true)
    if (!approved.ok) return
    assert.equal(approved.claim.status, 'approved')
    assert.equal(approved.claim.leg1FreeKm, 15)
    assert.equal(approved.claim.leg1Rate, 100)
    assert.equal(approved.claim.leg1Amount, homeRunLegAmount(50, 15, 100))
    assert.equal(approved.claim.leg2Amount, homeRunLegAmount(40, 15, 100))

    // Later Onboarding free-km change does not alter the approved claim figures.
    const afterFactChange = decideApproveHomeRunClaim({
      claim: { ...approved.claim, status: 'pending' },
      freeKm: 99,
      rate: 50,
    })
    // Re-approve path is blocked on already approved — snapshot stays.
    const already = decideApproveHomeRunClaim({ claim: approved.claim })
    assert.equal(already.ok, false)
    assert.equal(approved.claim.leg1FreeKm, 15)
    void afterFactChange

    // Cancel deletes the claim.
    const mem2 = seedMem({
      homeRun: () => ({ allow: true, freeKm: 20 }),
    })
    const b2 = await mem2.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(b2.ok, true)
    if (!b2.ok) return
    const c2 = await mem2.createHomeRunClaim({
      shiftId: b2.shift.id,
      tookUserId: 'driver_1',
      returnUserId: 'driver_1',
      returnDate: '2026-12-20',
      leg1Km: 30,
      leg2Km: 30,
    })
    assert.equal(c2.ok, true)
    assert.equal(mem2.homeRunClaimCount(), 1)
    const cancelled = await mem2.cancel({
      shiftId: b2.shift.id,
      actorUserId: 'admin',
      isStaff: true,
    })
    assert.equal(cancelled.ok, true)
    assert.equal(mem2.homeRunClaimCount(), 0)

    // Reject deletes the claim.
    const mem3 = seedMem({
      homeRun: () => ({ allow: true, freeKm: 20 }),
    })
    const b3 = await mem3.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(b3.ok, true)
    if (!b3.ok) return
    const c3 = await mem3.createHomeRunClaim({
      shiftId: b3.shift.id,
      tookUserId: 'driver_1',
      returnUserId: 'driver_1',
      returnDate: '2026-12-20',
      leg1Km: 30,
      leg2Km: 30,
    })
    assert.equal(c3.ok, true)
    const rejected = await mem3.reject({ shiftId: b3.shift.id })
    assert.equal(rejected.ok, true)
    if (!rejected.ok) return
    assert.equal(rejected.shift.status, 'rejected')
    assert.equal(mem3.homeRunClaimCount(), 0)

    // Pure create without allow writes nothing conceptually.
    const pureRefuse = decideCreateHomeRunClaim({
      shift: b3.shift,
      existingClaim: null,
      tookUserId: 'driver_1',
      returnUserId: 'driver_1',
      returnDate: '2026-12-20',
      leg1Km: 10,
      leg2Km: 10,
      homeRunAllow: false,
      freeKm: 0,
      newId: () => 'nope',
    })
    assert.equal(pureRefuse.ok, false)
  })
})
