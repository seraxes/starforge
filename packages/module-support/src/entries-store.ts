/**
 * Support entries store (S4+S6).
 * Thread: reply / note / status / assign. Does not call getMailer().
 * Shift-change done calls Fleet cancel (drop) or reassign (handoff) before the
 * ticket write. Reject leaves the shift. Failed Fleet leaves the ticket unchanged.
 * After save: answered mail on public reply; closed mail on done/rejected/withdraw.
 * Soft-fail; the entry and ticket stay. Notes do not send.
 */

import 'server-only'

import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'
import { getFormSubmissionForUser } from '@/modules/forms/api.server'

import {
  isSupportEntryType,
  planAssign,
  planReplyOrNote,
  planStatusChange,
  planWorkwearWithdraw,
  type SupportEntryType,
} from './entry-rules'
import { cancelFleetShift, reassignFleetShift } from './fleet-door'
import {
  parseShiftChangeAnswers,
  planShiftChangeFleetSideEffect,
  SHIFT_CHANGE_KIND_KEY,
} from './shift-change-rules'
import { sfSupportEntries, sfSupportTickets } from '@/modules/support/schema'
import type { SupportEntryRecord, SupportTicketRecord } from './types'
import {
  isSupportKindStatus,
  type SupportKindStatus,
} from './kind-rules'
import type { SupportTicketPriority, SupportSubjectKind } from './ticket-rules'

function newEntryId(): string {
  return `sent_${randomUUID().replace(/-/g, '')}`
}

function asSubjectKind(raw: string): SupportSubjectKind {
  const value = raw.trim()
  if (value === 'vehicle' || value === 'shift') return value
  return ''
}

function asStatus(raw: string): SupportTicketRecord['status'] {
  return isSupportKindStatus(raw) ? (raw as SupportKindStatus) : 'new'
}

function asPriority(raw: string): SupportTicketPriority {
  return raw.trim() === 'urgent' ? 'urgent' : 'normal'
}

function mapTicket(row: typeof sfSupportTickets.$inferSelect): SupportTicketRecord {
  return {
    id: row.id,
    kindKey: (row.kindKey ?? '').trim(),
    requesterUserId: (row.requesterUserId ?? '').trim(),
    openedByUserId: (row.openedByUserId ?? '').trim(),
    subjectKind: asSubjectKind(row.subjectKind ?? ''),
    subjectId: (row.subjectId ?? '').trim(),
    subjectLabel: (row.subjectLabel ?? '').trim(),
    title: (row.title ?? '').trim(),
    formSubmissionId: (row.formSubmissionId ?? '').trim(),
    status: asStatus(row.status ?? 'new'),
    assigneeUserId: (row.assigneeUserId ?? '').trim(),
    priority: asPriority(row.priority ?? 'normal'),
    dueAt: row.dueAt ?? null,
    resolvedAt: row.resolvedAt ?? null,
    resolutionNote: (row.resolutionNote ?? '').trim(),
    sourceKey: (row.sourceKey ?? '').trim(),
    createdAt: row.createdAt,
  }
}

function mapEntry(row: typeof sfSupportEntries.$inferSelect): SupportEntryRecord {
  const mediaRaw = row.mediaIds
  const mediaIds = Array.isArray(mediaRaw)
    ? mediaRaw.map((id) => String(id ?? '').trim()).filter(Boolean)
    : []
  const type = isSupportEntryType(row.type) ? row.type : ('reply' as SupportEntryType)
  return {
    id: row.id,
    ticketId: (row.ticketId ?? '').trim(),
    authorUserId: (row.authorUserId ?? '').trim(),
    type,
    body: (row.body ?? '').trim(),
    mediaIds,
    createdAt: row.createdAt,
  }
}

export async function getTicketById(ticketId: string): Promise<SupportTicketRecord | null> {
  const id = ticketId.trim()
  if (!id) return null
  const rows = await db
    .select()
    .from(sfSupportTickets)
    .where(eq(sfSupportTickets.id, id))
    .limit(1)
  const row = rows[0]
  return row ? mapTicket(row) : null
}

export async function listTicketsInStore(): Promise<SupportTicketRecord[]> {
  const rows = await db
    .select()
    .from(sfSupportTickets)
    .orderBy(desc(sfSupportTickets.createdAt))
  return rows.map(mapTicket)
}

export async function listEntriesForTicket(
  ticketId: string,
): Promise<SupportEntryRecord[]> {
  const id = ticketId.trim()
  if (!id) return []
  const rows = await db
    .select()
    .from(sfSupportEntries)
    .where(eq(sfSupportEntries.ticketId, id))
    .orderBy(asc(sfSupportEntries.createdAt))
  return rows.map(mapEntry)
}

export async function listEntriesForTickets(
  ticketIds: readonly string[],
): Promise<SupportEntryRecord[]> {
  const ids = [...new Set(ticketIds.map((id) => id.trim()).filter(Boolean))]
  if (ids.length === 0) return []
  const rows = await db
    .select()
    .from(sfSupportEntries)
    .where(inArray(sfSupportEntries.ticketId, ids))
    .orderBy(asc(sfSupportEntries.createdAt))
  return rows.map(mapEntry)
}

async function insertEntry(input: {
  ticketId: string
  authorUserId: string
  type: SupportEntryType
  body: string
  mediaIds?: string[]
  createdAt?: Date
}): Promise<SupportEntryRecord> {
  const id = newEntryId()
  const createdAt = input.createdAt ?? new Date()
  await db.insert(sfSupportEntries).values({
    id,
    ticketId: input.ticketId,
    authorUserId: input.authorUserId,
    type: input.type,
    body: input.body,
    mediaIds: input.mediaIds ?? [],
    createdAt,
  })
  const rows = await db
    .select()
    .from(sfSupportEntries)
    .where(and(eq(sfSupportEntries.id, id)))
    .limit(1)
  const saved = rows[0]
  if (!saved) throw new Error('Failed to write support entry.')
  return mapEntry(saved)
}

export type StaffWriteResult =
  | { ok: true; ticket: SupportTicketRecord; entry: SupportEntryRecord }
  | { ok: false; error: string }

export async function addReplyOrNoteInStore(input: {
  ticketId: string
  authorUserId: string
  type: 'reply' | 'note'
  body?: unknown
  mediaIds?: unknown
  isStaff: boolean
}): Promise<StaffWriteResult> {
  if (!input.isStaff) {
    return { ok: false, error: 'Only staff may reply or add a note.' }
  }
  const ticket = await getTicketById(input.ticketId)
  if (!ticket) return { ok: false, error: 'Request not found.' }

  const planned = planReplyOrNote({
    type: input.type,
    body: input.body,
    mediaIds: input.mediaIds,
    isStaff: input.isStaff,
  })
  if (!planned.ok) return planned

  const entry = await insertEntry({
    ticketId: ticket.id,
    authorUserId: input.authorUserId.trim(),
    type: planned.draft.type,
    body: planned.draft.body,
    mediaIds: planned.draft.mediaIds,
  })

  if (planned.draft.type === 'reply') {
    const { getKindByKey } = await import('./kinds-store')
    const { emitSupportMailAfterWrite } = await import('./mail')
    const kind = await getKindByKey(ticket.kindKey)
    await emitSupportMailAfterWrite({ action: 'reply', ticket, kind })
  }

  return { ok: true, ticket, entry }
}

async function runShiftChangeFleetBeforeStatus(input: {
  ticket: SupportTicketRecord
  nextStatus: string
  actorUserId: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (input.ticket.kindKey !== SHIFT_CHANGE_KIND_KEY) return { ok: true }
  // Reject leaves the shift — no Fleet call and no Forms read required.
  if (input.nextStatus === 'rejected') return { ok: true }
  if (input.nextStatus !== 'done') return { ok: true }

  const submission = await getFormSubmissionForUser(
    input.ticket.requesterUserId,
    input.ticket.formSubmissionId,
  )
  if (!submission) {
    return { ok: false, error: 'Shift-change answers were not found.' }
  }
  const answers = parseShiftChangeAnswers(submission.payload)
  const fleetPlan = planShiftChangeFleetSideEffect({
    nextStatus: input.nextStatus,
    formKind: answers.formKind,
    targetDriver: answers.targetDriver,
  })
  if ('ok' in fleetPlan && fleetPlan.ok === false) {
    return fleetPlan
  }
  if (!('call' in fleetPlan) || fleetPlan.call === 'none') {
    return { ok: true }
  }

  try {
    if (fleetPlan.call === 'cancel') {
      const result = await cancelFleetShift({
        shiftId: input.ticket.subjectId,
        actorUserId: input.actorUserId,
        isStaff: true,
      })
      if (!result.ok) {
        return { ok: false, error: 'Fleet is disabled.' }
      }
      if (!result.value.ok) {
        return { ok: false, error: result.value.error }
      }
      return { ok: true }
    }

    const result = await reassignFleetShift({
      shiftId: input.ticket.subjectId,
      newDriverUserId: fleetPlan.newDriverUserId,
    })
    if (!result.ok) {
      return { ok: false, error: 'Fleet is disabled.' }
    }
    if (!result.value.ok) {
      return { ok: false, error: result.value.error }
    }
    return { ok: true }
  } catch {
    return { ok: false, error: 'Fleet could not be reached.' }
  }
}

export async function changeStatusInStore(input: {
  ticketId: string
  authorUserId: string
  nextStatus: unknown
  reason?: unknown
  isStaff: boolean
  now?: Date
}): Promise<StaffWriteResult> {
  const ticket = await getTicketById(input.ticketId)
  if (!ticket) return { ok: false, error: 'Request not found.' }

  const planned = planStatusChange({
    currentStatus: ticket.status,
    nextStatus: input.nextStatus,
    reason: input.reason,
    isStaff: input.isStaff,
    now: input.now,
  })
  if (!planned.ok) return planned

  const fleetGate = await runShiftChangeFleetBeforeStatus({
    ticket,
    nextStatus: planned.draft.status,
    actorUserId: input.authorUserId.trim(),
  })
  if (!fleetGate.ok) return fleetGate

  const now = input.now ?? new Date()
  await db
    .update(sfSupportTickets)
    .set({
      status: planned.draft.status,
      resolutionNote: planned.draft.resolutionNote,
      resolvedAt: planned.draft.resolvedAt,
    })
    .where(eq(sfSupportTickets.id, ticket.id))

  const entry = await insertEntry({
    ticketId: ticket.id,
    authorUserId: input.authorUserId.trim(),
    type: 'status',
    body: planned.draft.entryBody,
    createdAt: now,
  })

  const updated = await getTicketById(ticket.id)
  if (!updated) return { ok: false, error: 'Failed to update status.' }

  if (updated.status === 'done' || updated.status === 'rejected') {
    const { getKindByKey } = await import('./kinds-store')
    const { emitSupportMailAfterWrite } = await import('./mail')
    const kind = await getKindByKey(updated.kindKey)
    await emitSupportMailAfterWrite({
      action: 'status',
      ticket: updated,
      kind,
      nextStatus: updated.status,
    })
  }

  return { ok: true, ticket: updated, entry }
}

export async function assignTicketInStore(input: {
  ticketId: string
  authorUserId: string
  assigneeUserId?: unknown
  isStaff: boolean
}): Promise<StaffWriteResult> {
  const ticket = await getTicketById(input.ticketId)
  if (!ticket) return { ok: false, error: 'Request not found.' }

  const planned = planAssign({
    assigneeUserId: input.assigneeUserId,
    isStaff: input.isStaff,
  })
  if (!planned.ok) return planned

  await db
    .update(sfSupportTickets)
    .set({ assigneeUserId: planned.draft.assigneeUserId })
    .where(eq(sfSupportTickets.id, ticket.id))

  const entry = await insertEntry({
    ticketId: ticket.id,
    authorUserId: input.authorUserId.trim(),
    type: 'assign',
    body: planned.draft.entryBody,
  })

  const updated = await getTicketById(ticket.id)
  if (!updated) return { ok: false, error: 'Failed to assign.' }
  return { ok: true, ticket: updated, entry }
}

export async function withdrawWorkwearInStore(input: {
  ticketId: string
  sessionUserId: string
  now?: Date
}): Promise<StaffWriteResult> {
  const ticket = await getTicketById(input.ticketId)
  if (!ticket) return { ok: false, error: 'Request not found.' }

  const planned = planWorkwearWithdraw({
    kindKey: ticket.kindKey,
    status: ticket.status,
    requesterUserId: ticket.requesterUserId,
    sessionUserId: input.sessionUserId,
    now: input.now,
  })
  if (!planned.ok) return planned

  const now = input.now ?? new Date()
  await db
    .update(sfSupportTickets)
    .set({
      status: planned.draft.status,
      resolutionNote: planned.draft.resolutionNote,
      resolvedAt: planned.draft.resolvedAt,
    })
    .where(eq(sfSupportTickets.id, ticket.id))

  const entry = await insertEntry({
    ticketId: ticket.id,
    authorUserId: input.sessionUserId.trim(),
    type: 'status',
    body: planned.draft.entryBody,
    createdAt: now,
  })

  const updated = await getTicketById(ticket.id)
  if (!updated) return { ok: false, error: 'Failed to withdraw.' }

  const { getKindByKey } = await import('./kinds-store')
  const { emitSupportMailAfterWrite } = await import('./mail')
  const kind = await getKindByKey(updated.kindKey)
  await emitSupportMailAfterWrite({
    action: 'withdraw',
    ticket: updated,
    kind,
    nextStatus: updated.status,
  })

  return { ok: true, ticket: updated, entry }
}
