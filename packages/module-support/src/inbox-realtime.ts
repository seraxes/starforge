/**
 * Live staff inbox publish after a new ticket (S5).
 * Core RealtimePort owns the push. A thrown publish is logged; the ticket stays.
 */

import 'server-only'

import { getRealtimePort } from '@/core/realtime'

import { planSupportInboxPublish } from './mail-rules'

/** Soft-fail publish. Does not roll back the ticket. */
export async function publishSupportTicketOpened(input: {
  ticketId: string
  kindKey: string
}): Promise<{ keepTicket: true }> {
  const planned = planSupportInboxPublish(input)
  try {
    await getRealtimePort().publish(planned.channel, planned.type, planned.payload)
  } catch (error) {
    console.error('[support] realtime publish failed', planned.channel, error)
  }
  return { keepTicket: planned.keepTicket }
}
