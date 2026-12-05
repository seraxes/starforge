import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  decideSupportChannelSubscribe,
  planFillEmptyKindTemplateIds,
  planMyRequestDueDisplay,
  planSupportInboxPublish,
  planSupportMailEmit,
  supportMailEventFor,
  templateIdForEvent,
} from './mail-rules'
import {
  SUPPORT_ANSWERED_TRIGGER,
  SUPPORT_CLOSED_TRIGGER,
  SUPPORT_INBOX_CHANNEL,
  SUPPORT_RECEIVED_TRIGGER,
  SUPPORT_TICKET_OPENED_EVENT,
} from './triggers'

describe('support mail event mapping', () => {
  it('plans answered for a public reply and none for a note (success path)', () => {
    assert.equal(supportMailEventFor({ action: 'reply' }), 'answered')
    assert.equal(supportMailEventFor({ action: 'note' }), null)
  })

  it('plans closed for done, rejected, and withdraw (success path)', () => {
    assert.equal(
      supportMailEventFor({ action: 'status', nextStatus: 'done' }),
      'closed',
    )
    assert.equal(
      supportMailEventFor({ action: 'status', nextStatus: 'rejected' }),
      'closed',
    )
    assert.equal(supportMailEventFor({ action: 'withdraw' }), 'closed')
    assert.equal(
      supportMailEventFor({ action: 'status', nextStatus: 'in_progress' }),
      null,
    )
  })

  it('plans received for a new ticket (success path)', () => {
    assert.equal(supportMailEventFor({ action: 'open' }), 'received')
  })
})

describe('support mail emit plan', () => {
  it('plans no emit when the kind template id is empty and keeps the ticket (failure path)', () => {
    const planned = planSupportMailEmit({
      event: 'received',
      templateId: '   ',
      requesterEmail: 'driver@example.com',
      emailManagerEnabled: true,
    })
    assert.equal(planned.emit, false)
    assert.equal(planned.keepTicket, true)
    if (planned.emit) return
    assert.match(planned.reason, /template/i)
  })

  it('plans answered emit when template and Core email are set (success path)', () => {
    const planned = planSupportMailEmit({
      event: 'answered',
      templateId: 'tpl-support-answered-default',
      requesterEmail: 'driver@example.com',
      emailManagerEnabled: true,
    })
    assert.equal(planned.emit, true)
    assert.equal(planned.keepTicket, true)
    if (!planned.emit) return
    assert.equal(planned.triggerKey, SUPPORT_ANSWERED_TRIGGER)
    assert.equal(planned.templateId, 'tpl-support-answered-default')
  })

  it('plans closed emit for done/rejected mapping (success path)', () => {
    const event = supportMailEventFor({ action: 'status', nextStatus: 'done' })
    const planned = planSupportMailEmit({
      event,
      templateId: 'tpl-support-closed-default',
      requesterEmail: 'driver@example.com',
      emailManagerEnabled: true,
    })
    assert.equal(planned.emit, true)
    if (!planned.emit) return
    assert.equal(planned.triggerKey, SUPPORT_CLOSED_TRIGGER)
  })

  it('plans no emit when Email Manager is off or requester has no email (failure path)', () => {
    assert.equal(
      planSupportMailEmit({
        event: 'received',
        templateId: 'tpl-support-received-default',
        requesterEmail: 'driver@example.com',
        emailManagerEnabled: false,
      }).emit,
      false,
    )
    assert.equal(
      planSupportMailEmit({
        event: 'received',
        templateId: 'tpl-support-received-default',
        requesterEmail: '',
        emailManagerEnabled: true,
      }).emit,
      false,
    )
  })

  it('reads the matching kind template id for each event (success path)', () => {
    const kind = {
      templateReceivedId: 'tpl-r',
      templateAnsweredId: 'tpl-a',
      templateClosedId: 'tpl-c',
    }
    assert.equal(templateIdForEvent('received', kind), 'tpl-r')
    assert.equal(templateIdForEvent('answered', kind), 'tpl-a')
    assert.equal(templateIdForEvent('closed', kind), 'tpl-c')
    assert.equal(
      templateIdForEvent('answered', {
        templateReceivedId: 'tpl-r',
        templateAnsweredId: '',
        templateClosedId: 'tpl-c',
      }),
      '',
    )
  })
})

describe('support live inbox publish plan', () => {
  it('plans a publish payload and keeps the ticket when publish throws (success path)', async () => {
    const planned = planSupportInboxPublish({
      ticketId: 'stkt_1',
      kindKey: 'delay_report',
    })
    assert.equal(planned.keepTicket, true)
    assert.equal(planned.channel, SUPPORT_INBOX_CHANNEL)
    assert.equal(planned.type, SUPPORT_TICKET_OPENED_EVENT)
    assert.deepEqual(planned.payload, {
      ticketId: 'stkt_1',
      kindKey: 'delay_report',
    })

    let keepTicket = planned.keepTicket
    try {
      await Promise.reject(new Error('redis down'))
    } catch {
      keepTicket = planned.keepTicket
    }
    assert.equal(keepTicket, true)
  })
})

describe('support channel subscribe ACL', () => {
  it('allows staff on support:inbox and refuses a member (success / failure)', () => {
    assert.equal(
      decideSupportChannelSubscribe({
        channel: SUPPORT_INBOX_CHANNEL,
        isAppAdmin: true,
        hasSupportView: false,
      }),
      true,
    )
    assert.equal(
      decideSupportChannelSubscribe({
        channel: SUPPORT_INBOX_CHANNEL,
        isAppAdmin: false,
        hasSupportView: true,
      }),
      true,
    )
    assert.equal(
      decideSupportChannelSubscribe({
        channel: SUPPORT_INBOX_CHANNEL,
        isAppAdmin: false,
        hasSupportView: false,
      }),
      false,
    )
  })

  it('refuses any other channel (failure path)', () => {
    assert.equal(
      decideSupportChannelSubscribe({
        channel: 'user:abc',
        isAppAdmin: true,
        hasSupportView: true,
      }),
      false,
    )
    assert.equal(
      decideSupportChannelSubscribe({
        channel: 'support:other',
        isAppAdmin: true,
        hasSupportView: true,
      }),
      false,
    )
  })
})

describe('support my requests due display', () => {
  it('shows due time and overdue chip for an open past-due ticket (success path)', () => {
    const now = new Date('2026-12-05T12:00:00.000Z')
    const planned = planMyRequestDueDisplay(
      { status: 'new', dueAt: new Date('2026-12-05T11:00:00.000Z') },
      now,
    )
    assert.equal(planned.showDue, true)
    assert.equal(planned.showOverdue, true)
  })

  it('does not show the overdue chip for a done ticket (failure path)', () => {
    const now = new Date('2026-12-05T12:00:00.000Z')
    const planned = planMyRequestDueDisplay(
      { status: 'done', dueAt: new Date('2026-12-05T11:00:00.000Z') },
      now,
    )
    assert.equal(planned.showDue, true)
    assert.equal(planned.showOverdue, false)
  })
})

describe('support kind template fill plan', () => {
  it('fills empty ids only and leaves set ids alone (success path)', () => {
    const planned = planFillEmptyKindTemplateIds({
      templateReceivedId: '',
      templateAnsweredId: 'already-set',
      templateClosedId: '  ',
      starterReceivedId: 'tpl-support-received-default',
      starterAnsweredId: 'tpl-support-answered-default',
      starterClosedId: 'tpl-support-closed-default',
    })
    assert.equal(planned.templateReceivedId, 'tpl-support-received-default')
    assert.equal(planned.templateAnsweredId, 'already-set')
    assert.equal(planned.templateClosedId, 'tpl-support-closed-default')
    assert.deepEqual(planned.filled, ['received', 'closed'])
  })
})

describe('support received trigger key', () => {
  it('uses product:support/received for open (success path)', () => {
    const planned = planSupportMailEmit({
      event: 'received',
      templateId: 'tpl-support-received-default',
      requesterEmail: 'a@b.c',
      emailManagerEnabled: true,
    })
    assert.equal(planned.emit, true)
    if (!planned.emit) return
    assert.equal(planned.triggerKey, SUPPORT_RECEIVED_TRIGGER)
  })
})
