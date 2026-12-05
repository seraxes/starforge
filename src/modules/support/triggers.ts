/** Email Manager trigger keys owned by product:support (S5). */

export const SUPPORT_RECEIVED_TRIGGER = 'product:support/received' as const
export const SUPPORT_ANSWERED_TRIGGER = 'product:support/answered' as const
export const SUPPORT_CLOSED_TRIGGER = 'product:support/closed' as const

export type SupportMailEvent = 'received' | 'answered' | 'closed'

export const SUPPORT_INBOX_CHANNEL = 'support:inbox' as const
export const SUPPORT_TICKET_OPENED_EVENT = 'support.ticket.opened' as const
