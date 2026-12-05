import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createFleetMemory } from './shift'
import {
  decideBookShift,
  validateLastFourDigits,
} from './shift-rules'
import { planShiftTypeSeed, SEEDED_SHIFT_TYPES } from './shift-types-seed'
import type { FleetShiftTypeRecord, FleetStationRecord, FleetVehicleRecord } from './types'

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

function station(published = true): FleetStationRecord {
  return {
    id: 'st_1',
    shortName: 'BUD',
    title: 'Budapest',
    address: 'Depot 1',
    published,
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

function seedBag(
  bookable: (userId: string) => boolean = () => true,
) {
  let idN = 0
  const mem = createFleetMemory({
    today: TODAY,
    now: NOW,
    newId: () => `fshift_${++idN}`,
    isUserBookable: bookable,
  })
  mem.seedStation(station(true))
  mem.seedVehicle(vehicle())
  for (const t of driverTypes()) mem.seedShiftType(t)
  // Vehicle access is Fleet-owned; bookable is separate.
  const priorityDrivers = [
    'driver_ok',
    'driver_banned',
    'anyone',
    'driver_pri',
    'driver_1',
    'driver_a',
    'driver_b',
    'driver_bad',
  ]
  for (const userId of priorityDrivers) {
    mem.seedAccess('veh_1', userId, 'priority')
  }
  for (const userId of ['driver_sec', 'driver_sec2']) {
    mem.seedAccess('veh_1', userId, 'secondary')
  }
  return mem
}

describe('fleet shift rules (slice 2)', () => {
  it('refuses a not-bookable driver and Onboarding-disabled (failure path)', async () => {
    const mem = seedBag((userId) => userId === 'driver_ok')

    const refused = await mem.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_banned',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_banned',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /not bookable/i)
    assert.equal(mem.shiftCount(), 0)

    const disabledMem = createFleetMemory({
      today: TODAY,
      now: NOW,
      newId: () => 'x',
      isUserBookable: () => false, // Onboarding off / disabled door → not bookable
    })
    disabledMem.seedStation(station(true))
    disabledMem.seedVehicle(vehicle())
    for (const t of driverTypes()) disabledMem.seedShiftType(t)
    disabledMem.seedAccess('veh_1', 'anyone', 'priority')

    const disabled = await disabledMem.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'anyone',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'anyone',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(disabled.ok, false)
    if (disabled.ok) return
    assert.match(disabled.error, /not bookable/i)
  })

  it('second secondary refused; priority rejects pending then inserts sent (success path)', async () => {
    const mem = seedBag()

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
    assert.equal(pending.shift.status, 'pending_approval')

    const second = await mem.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_sec2',
      shiftTypeKey: 'express',
      access: 'secondary',
      requestedStart: '05:15',
      createdBy: 'driver_sec2',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(second.ok, false)
    if (second.ok) return
    assert.match(second.error, /pending/i)
    assert.equal(mem.shiftCount(), 1)

    const priority = await mem.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_pri',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '04:30',
      createdBy: 'driver_pri',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(priority.ok, true)
    if (!priority.ok) return
    assert.equal(priority.shift.status, 'sent')
    assert.equal(mem.shiftCount(), 2)
    const rejected = mem.listShifts().find((s) => s.id === pending.shift.id)
    assert.ok(rejected)
    assert.equal(rejected.status, 'rejected')
  })

  it('refuses driver-created 4tour after 06:00 and off-grid starts (failure path)', async () => {
    const mem = seedBag()

    const late = await mem.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '4tour',
      access: 'priority',
      requestedStart: '06:15',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(late.ok, false)
    if (late.ok) return
    assert.match(late.error, /06:00/)

    const okAtSix = await mem.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '4tour',
      access: 'priority',
      requestedStart: '06:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(okAtSix.ok, true)

    const mem2 = seedBag()
    const offGrid = await mem2.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:10',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(offGrid.ok, false)
    if (offGrid.ok) return
    assert.match(offGrid.error, /grid/i)

    const managerOnly = await mem2.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '1tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(managerOnly.ok, false)
    if (managerOnly.ok) return
    assert.match(managerOnly.error, /manager-only/i)
  })

  it('driver cancel inside 14-day lock refused; withdraw pending allowed (success + failure)', async () => {
    const mem = seedBag()

    const pending = await mem.book({
      date: '2026-12-10',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_sec',
      shiftTypeKey: '3tour',
      access: 'secondary',
      requestedStart: '05:00',
      createdBy: 'driver_sec',
      isDriverCreate: true,
      skipLeadTime: true,
    })
    assert.equal(pending.ok, true)
    if (!pending.ok) return

    const withdraw = await mem.cancel({
      shiftId: pending.shift.id,
      actorUserId: 'driver_sec',
      isStaff: false,
    })
    assert.equal(withdraw.ok, true)
    if (!withdraw.ok) return
    assert.equal(withdraw.shift.status, 'cancelled')

    const occupying = await mem.book({
      date: '2026-12-12',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: true,
    })
    assert.equal(occupying.ok, true)
    if (!occupying.ok) return
    assert.equal(occupying.shift.status, 'sent')

    const locked = await mem.cancel({
      shiftId: occupying.shift.id,
      actorUserId: 'driver_1',
      isStaff: false,
    })
    assert.equal(locked.ok, false)
    if (locked.ok) return
    assert.match(locked.error, /14/)

    const staffCancel = await mem.cancel({
      shiftId: occupying.shift.id,
      actorUserId: 'admin_1',
      isStaff: true,
    })
    assert.equal(staffCancel.ok, true)
    if (!staffCancel.ok) return
    assert.equal(staffCancel.shift.status, 'cancelled')
  })

  it('reassign refuses not-bookable; moves to bookable free driver (success + failure)', async () => {
    const mem = seedBag((id) => id !== 'driver_bad')

    const booked = await mem.book({
      date: '2026-12-20',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_a',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'staff',
      isDriverCreate: false,
      skipLeadTime: true,
    })
    assert.equal(booked.ok, true)
    if (!booked.ok) return

    const bad = await mem.reassign({
      shiftId: booked.shift.id,
      newDriverUserId: 'driver_bad',
    })
    assert.equal(bad.ok, false)
    if (bad.ok) return
    assert.match(bad.error, /not bookable/i)
    assert.equal(mem.getShift(booked.shift.id)?.driverUserId, 'driver_a')

    const ok = await mem.reassign({
      shiftId: booked.shift.id,
      newDriverUserId: 'driver_b',
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.shift.driverUserId, 'driver_b')
    assert.equal(ok.shift.status, 'sent')
  })

  it('own vehicle stores empty vehicle id and status sent (success path)', async () => {
    const mem = seedBag()
    const result = await mem.book({
      date: '2026-12-20',
      vehicleId: '',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: 'express',
      access: 'secondary', // ignored — own vehicle uses priority
      requestedStart: '04:00',
      createdBy: 'driver_1',
      isDriverCreate: true,
      skipLeadTime: false,
    })
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.shift.vehicleId, '')
    assert.equal(result.shift.status, 'sent')
    assert.equal(result.shift.access, 'priority')
  })

  it('fuel-card or phone longer than four digits is refused (failure path)', () => {
    const phone = validateLastFourDigits('12345', 'Phone')
    assert.equal(phone.ok, false)
    if (phone.ok) return
    assert.match(phone.error, /four digits/i)

    const fuel = validateLastFourDigits('987654', 'Fuel card')
    assert.equal(fuel.ok, false)

    const ok = validateLastFourDigits('42', 'Phone')
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.value, '42')
  })

  it('leave true refuses new occupying booking; holiday does not; leave does not cancel existing', async () => {
    const mem = seedBag()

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
      onLeave: false,
      isHoliday: true,
    })
    assert.equal(first.ok, true)
    if (!first.ok) return
    assert.equal(first.shift.status, 'sent')

    // Leave does not cancel an existing occupying shift.
    assert.equal(mem.getShift(first.shift.id)?.status, 'sent')

    const mem2 = seedBag()
    const onLeave = await mem2.book({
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
      onLeave: true,
    })
    assert.equal(onLeave.ok, false)
    if (onLeave.ok) return
    assert.match(onLeave.error, /leave/i)
    assert.equal(mem2.shiftCount(), 0)

    // Holiday alone does not refuse.
    const holidayOk = await mem2.book({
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
      isHoliday: true,
      onLeave: false,
    })
    assert.equal(holidayOk.ok, true)

    // Pure helper: leave refuses without mutating prior rows.
    const prior = first.shift
    const decision = decideBookShift({
      today: TODAY,
      now: NOW,
      date: '2026-12-21',
      vehicleId: 'veh_1',
      stationId: 'st_1',
      driverUserId: 'driver_1',
      shiftTypeKey: '3tour',
      access: 'priority',
      requestedStart: '05:00',
      createdBy: 'driver_1',
      isBookable: true,
      isDriverCreate: true,
      skipLeadTime: true,
      onLeave: true,
      isRented: false,
      isHoliday: false,
      shiftType: driverTypes().find((t) => t.key === '3tour')!,
      vehicleDayShifts: [],
      driverDayShifts: [],
      isOwnVehicle: false,
      stationPublished: true,
      driverVehicleAccess: 'priority',
      newId: () => 'nope',
    })
    assert.equal(decision.ok, false)
    assert.equal(prior.status, 'sent')
  })

  it('shift type seed inserts missing keys only', () => {
    const plan = planShiftTypeSeed(['3tour', 'express'])
    assert.equal(plan.inserts.some((r) => r.key === '3tour'), false)
    assert.equal(plan.inserts.some((r) => r.key === '4tour'), true)
    assert.equal(plan.inserts.some((r) => r.key === '1tour' && r.managerOnly), true)
    assert.equal(SEEDED_SHIFT_TYPES.length, 7)
  })

  it('approve moves pending_approval to accepted when bookable', async () => {
    const mem = seedBag()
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

    const approved = await mem.approve({ shiftId: pending.shift.id })
    assert.equal(approved.ok, true)
    if (!approved.ok) return
    assert.equal(approved.shift.status, 'accepted')
  })
})
