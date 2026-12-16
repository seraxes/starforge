/**
 * product:support → Email Manager emits (emitEmailTrigger only).
 * A send failure must not roll back the ticket or entry.
 */

import 'server-only'

import { eq } from 'drizzle-orm'

import { db, sfUsers } from '@/core/db'

import {
  planSupportMailEmit,
  supportMailEventFor,
  templateIdForEvent,
  type SupportMailAction,
} from './mail-rules'
import type { SupportKindRecord, SupportTicketRecord } from './types'

const REQUESTS_LINK = '/account/requests'

async function resolveRequesterContact(userId: string): Promise<{
  email: string
  name: string
}> {
  const id = String(userId ?? '').trim()
  if (!id) return { email: '', name: '' }
  try {
    const rows = await db
      .select({ email: sfUsers.email, name: sfUsers.name })
      .from(sfUsers)
      .where(eq(sfUsers.id, id))
      .limit(1)
    const row = rows[0]
    return {
      email: (row?.email || '').trim().toLowerCase(),
      name: (row?.name || '').trim(),
    }
  } catch {
    return { email: '', name: '' }
  }
}

function statusLabelFor(
  ticket: SupportTicketRecord,
  kind: SupportKindRecord | null | undefined,
): string {
  const fromKind = kind?.statusLabels?.[ticket.status]?.trim()
  return fromKind || ticket.status
}

/**
 * Soft-fail emit after a ticket / entry write.
 * Skips when Email Manager is off, the kind template id is empty, or the
 * requester has no Core email. Thrown emit is logged; the row stays.
 */
export async function emitSupportMailAfterWrite(input: {
  action: SupportMailAction
  ticket: SupportTicketRecord
  kind: SupportKindRecord | null | undefined
  nextStatus?: string
}): Promise<{ plannedEmit: boolean }> {
  const event = supportMailEventFor({
    action: input.action,
    nextStatus: input.nextStatus ?? input.ticket.status,
  })
  const templateId = event
    ? templateIdForEvent(event, input.kind ?? {})
    : ''

  let emailManagerEnabled = false
  try {
    const { isEmailManagerEnabled } = await import('@/modules/email-manager/api.server')
    emailManagerEnabled = await isEmailManagerEnabled()
  } catch {
    emailManagerEnabled = false
  }

  const contact = await resolveRequesterContact(input.ticket.requesterUserId)
  const planned = planSupportMailEmit({
    event,
    templateId,
    requesterEmail: contact.email,
    emailManagerEnabled,
  })
  if (!planned.emit) return { plannedEmit: false }

  try {
    const { emitEmailTrigger } = await import('@/modules/email-manager/api.server')
    await emitEmailTrigger({
      triggerKey: planned.triggerKey,
      payload: {
        name: contact.name || contact.email,
        email: contact.email,
        title: input.ticket.title,
        status: statusLabelFor(input.ticket, input.kind),
        link: REQUESTS_LINK,
      },
    })
  } catch (error) {
    console.error('[support] emitEmailTrigger failed', planned.triggerKey, error)
  }
  return { plannedEmit: true }
}
