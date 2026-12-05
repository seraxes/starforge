import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  confirmationForDelayStatus,
  countDelayDeskTabs,
  planDelayDeskAfterStatusWrite,
  ticketsForDelayTab,
  type DelayDeskLogEntry,
} from './delay-desk'
import {
  entriesVisibleToRequester,
  filterInboxTickets,
  isTicketOverdue,
  planAssign,
  planReplyOrNote,
  planStatusChange,
  planWorkwearWithdraw,
  WORKWEAR_WITHDRAW_REASON,
} from './entry-rules'

describe('support entry visibility', () => {
  it('hides a note from the requester list and shows a reply (success path)', () => {
    const visible = entriesVisibleToRequester([
      { id: '1', type: 'reply', body: 'Public' },
      { id: '2', type: 'note', body: 'Internal' },
      { id: '3', type: 'status', body: 'in_progress' },
      { id: '4', type: 'assign', body: 'staff_1' },
    ])
    assert.deepEqual(
      visible.map((row) => row.id),
      ['1', '3'],
    )
    assert.equal(
      visible.some((row) => row.type === 'note'),
      false,
    )
  })
})

describe('support status change', () => {
  it('refuses reject with no reason and plans no write (failure path)', () => {
    const planned = planStatusChange({
      currentStatus: 'new',
      nextStatus: 'rejected',
      reason: '   ',
      isStaff: true,
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /reason/i)
  })

  it('accepts reject with a reason and sets resolvedAt (success path)', () => {
    const now = new Date('2026-12-05T12:00:00.000Z')
    const planned = planStatusChange({
      currentStatus: 'new',
      nextStatus: 'rejected',
      reason: 'Not needed',
      isStaff: true,
      now,
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.equal(planned.draft.status, 'rejected')
    assert.equal(planned.draft.resolutionNote, 'Not needed')
    assert.equal(planned.draft.resolvedAt?.toISOString(), now.toISOString())
  })

  it('allows done with an empty note (success path)', () => {
    const now = new Date('2026-12-05T12:00:00.000Z')
    const planned = planStatusChange({
      currentStatus: 'in_progress',
      nextStatus: 'done',
      reason: '',
      isStaff: true,
      now,
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.equal(planned.draft.status, 'done')
    assert.equal(planned.draft.resolutionNote, '')
    assert.equal(planned.draft.resolvedAt?.toISOString(), now.toISOString())
  })

  it('refuses a member reopen of a done ticket (failure path)', () => {
    const planned = planStatusChange({
      currentStatus: 'done',
      nextStatus: 'in_progress',
      isStaff: false,
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /staff/i)
  })

  it('allows staff reopen and clears resolvedAt (success path)', () => {
    const planned = planStatusChange({
      currentStatus: 'done',
      nextStatus: 'in_progress',
      isStaff: true,
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.equal(planned.draft.status, 'in_progress')
    assert.equal(planned.draft.resolvedAt, null)
  })

  it('refuses a member reply or note (failure path)', () => {
    const reply = planReplyOrNote({ type: 'reply', body: 'Hi', isStaff: false })
    assert.equal(reply.ok, false)
    const note = planReplyOrNote({ type: 'note', body: 'Secret', isStaff: false })
    assert.equal(note.ok, false)
    const assign = planAssign({ assigneeUserId: 'u1', isStaff: false })
    assert.equal(assign.ok, false)
  })
})

describe('support workwear withdraw', () => {
  it('allows the requester to withdraw a new workwear ticket (success path)', () => {
    const now = new Date('2026-12-05T12:00:00.000Z')
    const planned = planWorkwearWithdraw({
      kindKey: 'workwear',
      status: 'new',
      requesterUserId: 'user_driver',
      sessionUserId: 'user_driver',
      now,
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.equal(planned.draft.status, 'rejected')
    assert.equal(planned.draft.resolutionNote, WORKWEAR_WITHDRAW_REASON)
    assert.equal(planned.draft.entryBody, WORKWEAR_WITHDRAW_REASON)
    assert.equal(planned.draft.resolvedAt.toISOString(), now.toISOString())
  })

  it('refuses withdraw when a workwear ticket is in progress (failure path)', () => {
    const planned = planWorkwearWithdraw({
      kindKey: 'workwear',
      status: 'in_progress',
      requesterUserId: 'user_driver',
      sessionUserId: 'user_driver',
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /new/i)
  })

  it('refuses withdraw for a non-workwear kind (failure path)', () => {
    const planned = planWorkwearWithdraw({
      kindKey: 'vehicle_fault',
      status: 'new',
      requesterUserId: 'user_driver',
      sessionUserId: 'user_driver',
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /workwear/i)
  })
})

describe('support overdue and inbox filters', () => {
  it('marks overdue when dueAt is before now and status is open (success path)', () => {
    const now = new Date('2026-12-05T12:00:00.000Z')
    assert.equal(
      isTicketOverdue(
        { status: 'new', dueAt: new Date('2026-12-05T11:00:00.000Z') },
        now,
      ),
      true,
    )
    assert.equal(
      isTicketOverdue(
        { status: 'done', dueAt: new Date('2026-12-05T11:00:00.000Z') },
        now,
      ),
      false,
    )
  })

  it('filters mine, unassigned, kind, status, overdue (success path)', () => {
    const now = new Date('2026-12-05T12:00:00.000Z')
    const rows = [
      {
        id: '1',
        kindKey: 'delay_report',
        status: 'new',
        assigneeUserId: 'staff_a',
        dueAt: new Date('2026-12-05T10:00:00.000Z'),
      },
      {
        id: '2',
        kindKey: 'workwear',
        status: 'in_progress',
        assigneeUserId: '',
        dueAt: new Date('2026-12-06T10:00:00.000Z'),
      },
      {
        id: '3',
        kindKey: 'delay_report',
        status: 'done',
        assigneeUserId: '',
        dueAt: new Date('2026-12-05T10:00:00.000Z'),
      },
    ]
    assert.deepEqual(
      filterInboxTickets(rows, { mine: true, staffUserId: 'staff_a' }).map((r) => r.id),
      ['1'],
    )
    assert.deepEqual(
      filterInboxTickets(rows, { unassigned: true }).map((r) => r.id),
      ['2', '3'],
    )
    assert.deepEqual(
      filterInboxTickets(rows, { kind: 'delay_report', status: 'new' }).map((r) => r.id),
      ['1'],
    )
    assert.deepEqual(
      filterInboxTickets(rows, { overdue: true, now }).map((r) => r.id),
      ['1'],
    )
  })
})

describe('support delay desk', () => {
  const baseTickets = [
    { id: 'd1', kindKey: 'delay_report', status: 'new' },
    { id: 'd2', kindKey: 'delay_report', status: 'new' },
    { id: 'd3', kindKey: 'delay_report', status: 'in_progress' },
    { id: 'w1', kindKey: 'workwear', status: 'new' },
  ]

  it('moves submitted → forwarded: leaves submitted tab, bumps revision, returns counts and confirmation, clamps page (success path)', () => {
    const after = [
      { id: 'd1', kindKey: 'delay_report', status: 'in_progress' },
      { id: 'd2', kindKey: 'delay_report', status: 'new' },
      { id: 'd3', kindKey: 'delay_report', status: 'in_progress' },
    ]
    // Only card on submitted page 1 was d1 (pageSize 1, only one submitted left is d2).
    // Start with page 1 where d1 was the only card — after leave, submitted has d2 only.
    const onlyCardSetup = [{ id: 'd1', kindKey: 'delay_report', status: 'in_progress' }]
    const replyOnly = planDelayDeskAfterStatusWrite({
      tab: 'submitted',
      pageSize: 10,
      cardPage: 1,
      logPage: 1,
      previousRevision: 3,
      tickets: onlyCardSetup,
      reportId: 'd1',
      nextStatus: 'in_progress',
      logEntries: [
        {
          id: 'e1',
          ticketId: 'd1',
          type: 'status',
          body: 'in_progress',
          createdAt: new Date('2026-12-05T12:00:00.000Z'),
        },
      ] satisfies DelayDeskLogEntry[],
    })
    assert.equal(replyOnly.leftTab, true)
    assert.equal(replyOnly.revision, 4)
    assert.equal(replyOnly.confirmation, confirmationForDelayStatus('in_progress'))
    assert.equal(replyOnly.confirmation, 'Marked as forwarded.')
    assert.deepEqual(replyOnly.counts, {
      submitted: 0,
      forwarded: 1,
      accepted: 0,
      rejected: 0,
      all: 1,
    })
    assert.equal(replyOnly.cards.length, 0)
    assert.equal(replyOnly.cardPage, 1)
    assert.match(replyOnly.deskUrl, /tab=submitted/)
    assert.match(replyOnly.deskUrl, /page=1/)
    assert.match(replyOnly.deskUrl, /logPage=1/)

    const reply = planDelayDeskAfterStatusWrite({
      tab: 'submitted',
      pageSize: 10,
      cardPage: 1,
      logPage: 1,
      previousRevision: 0,
      tickets: after,
      reportId: 'd1',
      nextStatus: 'in_progress',
    })
    assert.equal(reply.leftTab, true)
    assert.equal(reply.revision, 1)
    assert.deepEqual(reply.counts, countDelayDeskTabs(after))
    assert.deepEqual(
      reply.cards.map((c) => c.id),
      ['d2'],
    )
    assert.equal(ticketsForDelayTab(after, 'submitted').length, 1)
  })

  it('status write that stays on all replaces that card and includes the log (success path)', () => {
    const after = [
      { id: 'd1', kindKey: 'delay_report', status: 'waiting' },
      { id: 'd2', kindKey: 'delay_report', status: 'new' },
    ]
    const log: DelayDeskLogEntry[] = [
      {
        id: 'e2',
        ticketId: 'd1',
        type: 'status',
        body: 'waiting',
        createdAt: new Date('2026-12-05T13:00:00.000Z'),
      },
      {
        id: 'e1',
        ticketId: 'd1',
        type: 'reply',
        body: 'Looking',
        createdAt: new Date('2026-12-05T12:00:00.000Z'),
      },
    ]
    const reply = planDelayDeskAfterStatusWrite({
      tab: 'all',
      pageSize: 10,
      cardPage: 1,
      logPage: 1,
      previousRevision: 5,
      tickets: after,
      reportId: 'd1',
      nextStatus: 'waiting',
      logEntries: log,
    })
    assert.equal(reply.leftTab, false)
    assert.equal(reply.replacedCard?.id, 'd1')
    assert.equal(reply.replacedCard?.status, 'waiting')
    assert.equal(reply.revision, 6)
    assert.equal(reply.log.length, 2)
    assert.equal(reply.log[0]?.id, 'e2')
    assert.deepEqual(reply.counts.all, 2)
    assert.equal(reply.confirmation, 'Marked as waiting.')
  })

  it('clamps card page when the only card leaves the tab (success path)', () => {
    const after = [
      { id: 'd1', kindKey: 'delay_report', status: 'in_progress' },
      { id: 'd2', kindKey: 'delay_report', status: 'new' },
    ]
    // Page 2 had only d1 (pageSize 1); after leave, submitted has one row → clamp to 1.
    const reply = planDelayDeskAfterStatusWrite({
      tab: 'submitted',
      pageSize: 1,
      cardPage: 2,
      logPage: 9,
      previousRevision: 1,
      tickets: after,
      reportId: 'd1',
      nextStatus: 'in_progress',
      logEntries: [],
    })
    assert.equal(reply.leftTab, true)
    assert.equal(reply.cardPage, 1)
    assert.equal(reply.logPage, 1)
    assert.deepEqual(
      reply.cards.map((c) => c.id),
      ['d2'],
    )
    assert.match(reply.deskUrl, /page=1/)
    assert.match(reply.deskUrl, /logPage=1/)
  })

  it('counts include waiting only under all (success path)', () => {
    const rows = [
      ...baseTickets,
      { id: 'd4', kindKey: 'delay_report', status: 'waiting' },
    ]
    const counts = countDelayDeskTabs(rows)
    assert.equal(counts.submitted, 2)
    assert.equal(counts.forwarded, 1)
    assert.equal(counts.all, 4)
    assert.equal(ticketsForDelayTab(rows, 'all').length, 4)
    assert.equal(
      ticketsForDelayTab(rows, 'submitted').some((r) => r.status === 'waiting'),
      false,
    )
  })
})
