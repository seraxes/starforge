/**
 * Pure Support mail / live-inbox planners (S5).
 * No SMTP, Redis, or database — unit tests call these only.
 */

import { isTicketOverdue } from './entry-rules'
import {
  SUPPORT_ANSWERED_TRIGGER,
  SUPPORT_CLOSED_TRIGGER,
  SUPPORT_INBOX_CHANNEL,
  SUPPORT_RECEIVED_TRIGGER,
  SUPPORT_TICKET_OPENED_EVENT,
  type SupportMailEvent,
} from './triggers'

export type SupportMailAction =
  | 'open'
  | 'reply'
  | 'note'
  | 'status'
  | 'withdraw'

/** Which mail event a write maps to. Note → none. Done/rejected/withdraw → closed. */
export function supportMailEventFor(input: {
  action: SupportMailAction
  nextStatus?: unknown
}): SupportMailEvent | null {
  if (input.action === 'open') return 'received'
  if (input.action === 'reply') return 'answered'
  if (input.action === 'note') return null
  if (input.action === 'withdraw') return 'closed'
  if (input.action === 'status') {
    const status = String(input.nextStatus ?? '').trim()
    if (status === 'done' || status === 'rejected') return 'closed'
    return null
  }
  return null
}

export function supportTriggerForEvent(event: SupportMailEvent): string {
  if (event === 'received') return SUPPORT_RECEIVED_TRIGGER
  if (event === 'answered') return SUPPORT_ANSWERED_TRIGGER
  return SUPPORT_CLOSED_TRIGGER
}

export function templateIdForEvent(
  event: SupportMailEvent,
  kind: {
    templateReceivedId?: string | null
    templateAnsweredId?: string | null
    templateClosedId?: string | null
  },
): string {
  if (event === 'received') return String(kind.templateReceivedId ?? '').trim()
  if (event === 'answered') return String(kind.templateAnsweredId ?? '').trim()
  return String(kind.templateClosedId ?? '').trim()
}

export type SupportMailEmitPlan =
  | {
      emit: true
      event: SupportMailEvent
      triggerKey: string
      templateId: string
      keepTicket: true
    }
  | {
      emit: false
      reason: string
      keepTicket: true
    }

/**
 * Plan whether to call emitEmailTrigger.
 * Empty template id, Email Manager off, or missing requester email → no emit.
 * The ticket / entry always stays.
 */
export function planSupportMailEmit(input: {
  event: SupportMailEvent | null
  templateId?: unknown
  requesterEmail?: unknown
  emailManagerEnabled: boolean
}): SupportMailEmitPlan {
  if (!input.event) {
    return { emit: false, reason: 'No mail event for this write.', keepTicket: true }
  }
  if (!input.emailManagerEnabled) {
    return { emit: false, reason: 'Email Manager is off.', keepTicket: true }
  }
  const templateId = String(input.templateId ?? '').trim()
  if (!templateId) {
    return { emit: false, reason: 'Kind template id is empty.', keepTicket: true }
  }
  const email = String(input.requesterEmail ?? '').trim()
  if (!email) {
    return { emit: false, reason: 'Requester has no Core email.', keepTicket: true }
  }
  return {
    emit: true,
    event: input.event,
    triggerKey: supportTriggerForEvent(input.event),
    templateId,
    keepTicket: true,
  }
}

export type SupportInboxPublishPlan = {
  keepTicket: true
  channel: typeof SUPPORT_INBOX_CHANNEL
  type: typeof SUPPORT_TICKET_OPENED_EVENT
  payload: { ticketId: string; kindKey: string }
}

/** Plan a live-inbox publish after a new ticket. A thrown publish still keeps the ticket. */
export function planSupportInboxPublish(input: {
  ticketId: string
  kindKey: string
}): SupportInboxPublishPlan {
  return {
    keepTicket: true,
    channel: SUPPORT_INBOX_CHANNEL,
    type: SUPPORT_TICKET_OPENED_EVENT,
    payload: {
      ticketId: String(input.ticketId ?? '').trim(),
      kindKey: String(input.kindKey ?? '').trim(),
    },
  }
}

/** Pure channel ACL. Only support:inbox; app admin or admin.support view. */
export function decideSupportChannelSubscribe(input: {
  channel: string
  isAppAdmin: boolean
  hasSupportView: boolean
}): boolean {
  if (String(input.channel ?? '').trim() !== SUPPORT_INBOX_CHANNEL) return false
  return Boolean(input.isAppAdmin) || Boolean(input.hasSupportView)
}

export type MyRequestDueDisplay = {
  showDue: boolean
  showOverdue: boolean
  dueAt: Date | null
}

/** My requests: due time when set; overdue chip only for open past-due tickets. */
export function planMyRequestDueDisplay(
  ticket: { status: string; dueAt: Date | null | undefined },
  now: Date,
): MyRequestDueDisplay {
  const dueAt =
    ticket.dueAt instanceof Date
      ? ticket.dueAt
      : ticket.dueAt
        ? new Date(ticket.dueAt)
        : null
  const validDue = dueAt && !Number.isNaN(dueAt.getTime()) ? dueAt : null
  return {
    showDue: Boolean(validDue),
    showOverdue: isTicketOverdue({ status: ticket.status, dueAt: validDue }, now),
    dueAt: validDue,
  }
}

/**
 * Plan which empty kind template ids to fill with starter ids.
 * Does not replace a set id. Does not touch label / who-may-open / due / status labels.
 */
export function planFillEmptyKindTemplateIds(input: {
  templateReceivedId: string
  templateAnsweredId: string
  templateClosedId: string
  starterReceivedId: string
  starterAnsweredId: string
  starterClosedId: string
}): {
  templateReceivedId: string
  templateAnsweredId: string
  templateClosedId: string
  filled: Array<'received' | 'answered' | 'closed'>
} {
  const filled: Array<'received' | 'answered' | 'closed'> = []
  let templateReceivedId = String(input.templateReceivedId ?? '').trim()
  let templateAnsweredId = String(input.templateAnsweredId ?? '').trim()
  let templateClosedId = String(input.templateClosedId ?? '').trim()
  if (!templateReceivedId && input.starterReceivedId.trim()) {
    templateReceivedId = input.starterReceivedId.trim()
    filled.push('received')
  }
  if (!templateAnsweredId && input.starterAnsweredId.trim()) {
    templateAnsweredId = input.starterAnsweredId.trim()
    filled.push('answered')
  }
  if (!templateClosedId && input.starterClosedId.trim()) {
    templateClosedId = input.starterClosedId.trim()
    filled.push('closed')
  }
  return { templateReceivedId, templateAnsweredId, templateClosedId, filled }
}
