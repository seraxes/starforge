import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { runSupportDoor } from './door'
import {
  planHomeSummary,
  planHomeSummaryRows,
  planListTicketsForSubject,
  planShiftChangeFleetSideEffect,
  planShiftChangeOpen,
  SHIFT_CHANGE_KIND_KEY,
  type FleetGetShiftDoorResult,
} from './shift-change-rules'

function occupyingShift(partial?: {
  id?: string
  date?: string
  status?: string
}): FleetGetShiftDoorResult {
  return {
    ok: true,
    value: {
      id: partial?.id ?? 'shift_1',
      date: partial?.date ?? '2026-12-10',
      status: partial?.status ?? 'accepted',
    },
  }
}

describe('planShiftChangeOpen', () => {
  it('refuses when Fleet is disabled and plans no write (failure path)', () => {
    const planned = planShiftChangeOpen({
      today: '2026-12-05',
      fleetDoor: { ok: false, reason: 'disabled' },
      openTicketsForShift: [],
      formKind: 'drop',
      targetDriver: '',
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /Fleet is disabled/i)
  })

  it('refuses a thrown Fleet read and a missing shift (failure path)', () => {
    const thrown = planShiftChangeOpen({
      today: '2026-12-05',
      fleetDoor: { ok: false, reason: 'disabled' },
      fleetThrown: true,
      openTicketsForShift: [],
      formKind: 'drop',
      targetDriver: '',
    })
    assert.equal(thrown.ok, false)
    if (thrown.ok) return
    assert.match(thrown.error, /could not be reached/i)

    const missing = planShiftChangeOpen({
      today: '2026-12-05',
      fleetDoor: { ok: true, value: null },
      openTicketsForShift: [],
      formKind: 'drop',
      targetDriver: '',
    })
    assert.equal(missing.ok, false)
    if (missing.ok) return
    assert.match(missing.error, /not found/i)
  })

  it('refuses a date after today plus 14 days (failure path)', () => {
    const planned = planShiftChangeOpen({
      today: '2026-12-05',
      fleetDoor: occupyingShift({ date: '2026-12-20' }),
      openTicketsForShift: [],
      formKind: 'drop',
      targetDriver: '',
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /cancel lock/i)
  })

  it('allows an occupying shift inside the lock (success path)', () => {
    const planned = planShiftChangeOpen({
      today: '2026-12-05',
      fleetDoor: occupyingShift({ date: '2026-12-19', status: 'sent' }),
      openTicketsForShift: [],
      formKind: 'drop',
      targetDriver: '',
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.equal(planned.formKind, 'drop')
  })

  it('refuses pending_approval, rejected, cancelled, and completed (failure path)', () => {
    for (const status of [
      'pending_approval',
      'rejected',
      'cancelled',
      'completed',
    ]) {
      const planned = planShiftChangeOpen({
        today: '2026-12-05',
        fleetDoor: occupyingShift({ status }),
        openTicketsForShift: [],
        formKind: 'drop',
        targetDriver: '',
      })
      assert.equal(planned.ok, false, status)
    }
  })

  it('refuses a second open ticket for the same shift (failure path)', () => {
    const planned = planShiftChangeOpen({
      today: '2026-12-05',
      fleetDoor: occupyingShift(),
      openTicketsForShift: [{ status: 'new' }],
      formKind: 'handoff',
      targetDriver: 'driver_b',
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /already has an open/i)
  })

  it('refuses a handoff with an empty target driver (failure path)', () => {
    const planned = planShiftChangeOpen({
      today: '2026-12-05',
      fleetDoor: occupyingShift(),
      openTicketsForShift: [],
      formKind: 'handoff',
      targetDriver: '   ',
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /target driver/i)
  })

  it('allows a handoff with a target and ignores done/rejected prior tickets (success path)', () => {
    const planned = planShiftChangeOpen({
      today: '2026-12-05',
      fleetDoor: occupyingShift({ status: 'awaiting_transfer' }),
      openTicketsForShift: [{ status: 'done' }, { status: 'rejected' }],
      formKind: 'handoff',
      targetDriver: 'driver_b',
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.equal(planned.formKind, 'handoff')
    assert.equal(planned.targetDriver, 'driver_b')
  })
})

describe('planShiftChangeFleetSideEffect', () => {
  it('plans cancel for an accepted drop and not reassign (success path)', () => {
    const planned = planShiftChangeFleetSideEffect({
      nextStatus: 'done',
      formKind: 'drop',
      targetDriver: 'ignored',
    })
    assert.deepEqual(planned, { call: 'cancel' })
  })

  it('plans reassign for an accepted handoff (success path)', () => {
    const planned = planShiftChangeFleetSideEffect({
      nextStatus: 'done',
      formKind: 'handoff',
      targetDriver: 'driver_b',
    })
    assert.deepEqual(planned, {
      call: 'reassign',
      newDriverUserId: 'driver_b',
    })
  })

  it('plans no Fleet call for reject (success path)', () => {
    const planned = planShiftChangeFleetSideEffect({
      nextStatus: 'rejected',
      formKind: 'drop',
      targetDriver: '',
    })
    assert.deepEqual(planned, { call: 'none' })
  })

  it('refuses a done handoff with an empty target (failure path)', () => {
    const planned = planShiftChangeFleetSideEffect({
      nextStatus: 'done',
      formKind: 'handoff',
      targetDriver: '',
    })
    assert.equal('ok' in planned && planned.ok === false, true)
  })
})

describe('planListTicketsForSubject', () => {
  it('refuses an unknown subject kind (failure path)', () => {
    const planned = planListTicketsForSubject({
      subjectKind: 'user',
      subjectId: 'u1',
      tickets: [],
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /Unknown subject kind/i)
  })

  it('refuses an empty subject id (failure path)', () => {
    const planned = planListTicketsForSubject({
      subjectKind: 'vehicle',
      subjectId: '  ',
      tickets: [],
    })
    assert.equal(planned.ok, false)
  })

  it('returns matching vehicle tickets only (success path)', () => {
    const planned = planListTicketsForSubject({
      subjectKind: 'vehicle',
      subjectId: 'car_1',
      tickets: [
        {
          id: 'a',
          subjectKind: 'vehicle',
          subjectId: 'car_1',
          kindKey: SHIFT_CHANGE_KIND_KEY,
        },
        {
          id: 'b',
          subjectKind: 'vehicle',
          subjectId: 'car_2',
          kindKey: 'vehicle_fault',
        },
        {
          id: 'c',
          subjectKind: 'shift',
          subjectId: 'car_1',
          kindKey: 'damage',
        },
      ],
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.deepEqual(
      planned.tickets.map((row) => row.id),
      ['a'],
    )
  })
})

describe('planHomeSummary', () => {
  it('counts open, overdue, and unassigned (success path)', () => {
    const now = new Date('2026-12-05T12:00:00.000Z')
    const summary = planHomeSummary(
      [
        {
          status: 'new',
          dueAt: new Date('2026-12-04T00:00:00.000Z'),
          assigneeUserId: '',
        },
        {
          status: 'in_progress',
          dueAt: new Date('2026-12-06T00:00:00.000Z'),
          assigneeUserId: 'staff_1',
        },
        {
          status: 'done',
          dueAt: new Date('2026-12-01T00:00:00.000Z'),
          assigneeUserId: '',
        },
        {
          status: 'rejected',
          dueAt: new Date('2026-12-01T00:00:00.000Z'),
          assigneeUserId: '',
        },
        {
          status: 'waiting',
          dueAt: null,
          assigneeUserId: '',
        },
      ],
      now,
    )
    assert.deepEqual(summary, { open: 3, overdue: 1, unassigned: 2 })
  })
})

describe('planHomeSummaryRows', () => {
  it('maps new / overdue warning / unassigned rows (success path)', () => {
    const now = new Date('2026-12-05T12:00:00.000Z')
    const rows = planHomeSummaryRows(
      [
        {
          status: 'new',
          dueAt: new Date('2026-12-06T00:00:00.000Z'),
          assigneeUserId: 's1',
        },
        {
          status: 'in_progress',
          dueAt: new Date('2026-12-04T00:00:00.000Z'),
          assigneeUserId: '',
        },
      ],
      now,
    )
    assert.equal(rows.find((r) => r.key === 'support.new')?.count, 1)
    assert.equal(rows.find((r) => r.key === 'support.overdue')?.tone, 'warning')
  })
})

describe('runSupportDoor pack-off gate for S6', () => {
  it('returns disabled and does not call Fleet work (failure path)', async () => {
    let fleetCalled = 0
    const result = await runSupportDoor(false, async () => {
      fleetCalled += 1
      return planShiftChangeOpen({
        today: '2026-12-05',
        fleetDoor: occupyingShift(),
        openTicketsForShift: [],
        formKind: 'drop',
        targetDriver: '',
      })
    })
    assert.deepEqual(result, { ok: false, reason: 'disabled' })
    assert.equal(fleetCalled, 0)
  })
})
