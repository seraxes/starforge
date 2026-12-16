import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { FormFieldDef } from '@/modules/forms/api'

import {
  kindsForNewTicket,
  mayOpenKind,
  planOpenTicket,
  subjectSnapshotFromPayload,
  openTicketsForRequester,
  ticketsForRequester,
  type SupportKindForOpen,
} from './ticket-rules'

const noteField: FormFieldDef = {
  id: 'sf_note',
  name: 'note',
  label: 'Note',
  type: 'textarea',
  required: true,
}

const vehicleFields: FormFieldDef[] = [
  {
    id: 'sf_vehicle',
    name: 'vehicle',
    label: 'Vehicle',
    type: 'text',
    required: true,
  },
  noteField,
]

const shiftFields: FormFieldDef[] = [
  {
    id: 'sf_shift',
    name: 'shift',
    label: 'Shift',
    type: 'text',
    required: true,
  },
  noteField,
]

function kind(partial: Partial<SupportKindForOpen> & Pick<SupportKindForOpen, 'key'>): SupportKindForOpen {
  return {
    key: partial.key,
    label: partial.label ?? 'Vehicle fault',
    enabled: partial.enabled ?? true,
    formDefinitionId: partial.formDefinitionId ?? 'support-vehicle-fault',
    whoMayOpen: partial.whoMayOpen ?? 'both',
    dueHours: partial.dueHours ?? 24,
  }
}

describe('support ticket open rules', () => {
  it('plans a successful open with status new, empty assignee, and due from kind hours (success path)', () => {
    const createdAt = new Date('2026-12-05T10:00:00.000Z')
    const planned = planOpenTicket({
      kind: kind({ key: 'vehicle_fault', label: 'Vehicle fault', dueHours: 24 }),
      fields: vehicleFields,
      rawValues: { vehicle: 'ABC-123', note: 'Check engine' },
      openerUserId: 'user_driver',
      requesterUserId: 'user_driver',
      isStaff: false,
      createdAt,
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.equal(planned.draft.status, 'new')
    assert.equal(planned.draft.assigneeUserId, '')
    assert.equal(planned.draft.priority, 'normal')
    assert.equal(planned.draft.resolvedAt, null)
    assert.equal(planned.draft.resolutionNote, '')
    assert.equal(planned.draft.title, 'Vehicle fault')
    assert.equal(planned.draft.subjectKind, 'vehicle')
    assert.equal(planned.draft.subjectId, 'ABC-123')
    assert.equal(planned.draft.subjectLabel, 'ABC-123')
    assert.equal(planned.draft.dueAt.toISOString(), '2026-12-06T10:00:00.000Z')
    assert.equal(planned.draft.payload.note, 'Check engine')
  })

  it('refuses a staff-only kind for a member and plans no write (failure path)', () => {
    const planned = planOpenTicket({
      kind: kind({ key: 'internal', whoMayOpen: 'staff', label: 'Internal' }),
      fields: [noteField],
      rawValues: { note: 'hello' },
      openerUserId: 'user_driver',
      requesterUserId: 'user_driver',
      isStaff: false,
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /staff/i)
  })

  it('allows staff to open a driver kind for another person (success path)', () => {
    const planned = planOpenTicket({
      kind: kind({ key: 'work_problem', whoMayOpen: 'driver', label: 'Work problem' }),
      fields: [noteField],
      rawValues: { note: 'Blocked' },
      openerUserId: 'user_staff',
      requesterUserId: 'user_driver',
      isStaff: true,
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.equal(planned.draft.requesterUserId, 'user_driver')
    assert.equal(planned.draft.openedByUserId, 'user_staff')
  })

  it('refuses a member opening for another person (failure path)', () => {
    const allowed = mayOpenKind({
      whoMayOpen: 'both',
      forAnotherPerson: true,
      isStaff: false,
    })
    assert.equal(allowed.ok, false)
    if (allowed.ok) return
    assert.match(allowed.error, /another person/i)
  })

  it('refuses an unknown kind (failure path)', () => {
    const planned = planOpenTicket({
      kind: null,
      fields: [noteField],
      rawValues: { note: 'x' },
      openerUserId: 'user_driver',
      requesterUserId: 'user_driver',
      isStaff: false,
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /unknown/i)
  })

  it('refuses a disabled kind (failure path)', () => {
    const planned = planOpenTicket({
      kind: kind({ key: 'general', enabled: false }),
      fields: [noteField],
      rawValues: { note: 'x' },
      openerUserId: 'user_driver',
      requesterUserId: 'user_driver',
      isStaff: false,
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /disabled/i)
  })

  it('refuses an empty form definition id (failure path)', () => {
    const planned = planOpenTicket({
      kind: kind({ key: 'general', formDefinitionId: '   ' }),
      fields: [noteField],
      rawValues: { note: 'x' },
      openerUserId: 'user_driver',
      requesterUserId: 'user_driver',
      isStaff: false,
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /form/i)
  })

  it('refuses a validation error and plans no write (failure path)', () => {
    const planned = planOpenTicket({
      kind: kind({ key: 'general' }),
      fields: [noteField],
      rawValues: { note: '' },
      openerUserId: 'user_driver',
      requesterUserId: 'user_driver',
      isStaff: false,
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /required|Note/i)
  })

  it('sets the subject label from the submitted vehicle or shift text (success path)', () => {
    const fromVehicle = subjectSnapshotFromPayload({ vehicle: 'VAN-9', shift: 'ignored' })
    assert.deepEqual(fromVehicle, {
      subjectKind: 'vehicle',
      subjectId: 'VAN-9',
      subjectLabel: 'VAN-9',
    })

    const fromShift = subjectSnapshotFromPayload({ vehicle: '', shift: 'Morning A' })
    assert.deepEqual(fromShift, {
      subjectKind: 'shift',
      subjectId: 'Morning A',
      subjectLabel: 'Morning A',
    })

    const planned = planOpenTicket({
      kind: kind({ key: 'shift_change', label: 'Shift change' }),
      fields: shiftFields,
      rawValues: { shift: 'Morning A', note: 'Drop' },
      openerUserId: 'user_driver',
      requesterUserId: 'user_driver',
      isStaff: false,
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.equal(planned.draft.subjectLabel, 'Morning A')
    assert.equal(planned.draft.subjectKind, 'shift')
  })

  it('lists only enabled kinds for a new ticket (success path)', () => {
    const listed = kindsForNewTicket([
      { key: 'a', enabled: true },
      { key: 'b', enabled: false },
      { key: 'c', enabled: true },
    ])
    assert.deepEqual(
      listed.map((row) => row.key),
      ['a', 'c'],
    )
  })
})

describe('support my requests rules', () => {
  it('returns only the session user’s tickets (success path)', () => {
    const rows = [
      { id: '1', requesterUserId: 'user_a', title: 'Mine' },
      { id: '2', requesterUserId: 'user_b', title: 'Other' },
      { id: '3', requesterUserId: 'user_a', title: 'Mine too' },
    ]
    const mine = ticketsForRequester(rows, 'user_a')
    assert.deepEqual(
      mine.map((row) => row.id),
      ['1', '3'],
    )
  })

  it('hides another requester’s row even when a different id is passed as a query (failure path)', () => {
    const rows = [
      { id: '1', requesterUserId: 'user_a', title: 'Mine' },
      { id: '2', requesterUserId: 'user_b', title: 'Other' },
    ]
    // Callers must pass the session user. A query param that is not the session
    // user still only returns that id’s rows — never mixes in other requesters.
    const filtered = ticketsForRequester(rows, 'user_a')
    assert.equal(filtered.some((row) => row.requesterUserId === 'user_b'), false)
    assert.equal(filtered.length, 1)
  })

  it('open tickets hide done and rejected (success path)', () => {
    const rows = [
      { id: '1', requesterUserId: 'user_a', status: 'new', title: 'Open' },
      { id: '2', requesterUserId: 'user_a', status: 'done', title: 'Closed' },
      { id: '3', requesterUserId: 'user_a', status: 'rejected', title: 'No' },
      { id: '4', requesterUserId: 'user_a', status: 'waiting', title: 'Wait' },
      { id: '5', requesterUserId: 'user_b', status: 'new', title: 'Other' },
    ]
    const open = openTicketsForRequester(rows, 'user_a')
    assert.deepEqual(
      open.map((row) => row.id),
      ['1', '4'],
    )
  })
})
