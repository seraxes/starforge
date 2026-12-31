/**
 * Support tickets store (S3+S6).
 * Answers stay in Forms — this pack stores definition id + submission id only.
 * Pack action and public door openTicket share openTicketInStore.
 * Shift-change open calls Fleet getShift; accept/reject Fleet work lives in entries-store.
 * After save: received mail + support:inbox publish (soft-fail; ticket stays).
 */

import 'server-only'

import { and, count, desc, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'
import type { FormFieldDef, FormSubmissionPayload } from '@/modules/forms/api'
import { createFormSubmissionForUser } from '@/modules/forms/api.server'

import { getFleetShift } from './fleet-door'
import { getKindByKey, listKindsInStore } from './kinds-store'
import {
  isSupportKindStatus,
  type SupportKindStatus,
} from './kind-rules'
import {
  parseShiftChangeAnswers,
  planShiftChangeOpen,
  SHIFT_CHANGE_KIND_KEY,
  type FleetGetShiftDoorResult,
} from './shift-change-rules'
import {
  planOpenTicket,
  ticketsForRequester,
  type SupportSubjectKind,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from './ticket-rules'
import { sfSupportTickets } from '@/modules/support/schema'
import type { SupportMyRequestRow, SupportTicketRecord } from './types'

function newTicketId(): string {
  return `stkt_${randomUUID().replace(/-/g, '')}`
}

function asSubjectKind(raw: string): SupportSubjectKind {
  const value = raw.trim()
  if (value === 'vehicle' || value === 'shift') return value
  return ''
}

function asStatus(raw: string): SupportTicketStatus {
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

export async function countTicketsForKindKey(kindKey: string): Promise<number> {
  const key = kindKey.trim()
  if (!key) return 0
  const rows = await db
    .select({ value: count() })
    .from(sfSupportTickets)
    .where(eq(sfSupportTickets.kindKey, key))
  return Number(rows[0]?.value ?? 0)
}

export async function listTicketsForRequester(
  sessionUserId: string,
): Promise<SupportTicketRecord[]> {
  const uid = sessionUserId.trim()
  if (!uid) return []
  const rows = await db
    .select()
    .from(sfSupportTickets)
    .where(eq(sfSupportTickets.requesterUserId, uid))
    .orderBy(desc(sfSupportTickets.createdAt))
  // Defense in depth: filter again in the pure helper (query param cannot widen).
  return ticketsForRequester(rows.map(mapTicket), uid)
}

export async function listMyRequestRows(
  sessionUserId: string,
): Promise<SupportMyRequestRow[]> {
  const tickets = await listTicketsForRequester(sessionUserId)
  const kinds = await listKindsInStore()
  const byKey = new Map(kinds.map((row) => [row.key, row]))
  return tickets.map((ticket) => {
    const kind = byKey.get(ticket.kindKey)
    const statusLabel =
      kind?.statusLabels?.[ticket.status]?.trim() || ticket.status
    return {
      ...ticket,
      kindLabel: kind?.label?.trim() || ticket.kindKey,
      statusLabel,
    }
  })
}

export async function listTicketsForSubjectInStore(input: {
  subjectKind: string
  subjectId: string
}): Promise<SupportTicketRecord[]> {
  const subjectKind = input.subjectKind.trim()
  const subjectId = input.subjectId.trim()
  if (!subjectKind || !subjectId) return []
  const rows = await db
    .select()
    .from(sfSupportTickets)
    .where(
      and(
        eq(sfSupportTickets.subjectKind, subjectKind),
        eq(sfSupportTickets.subjectId, subjectId),
      ),
    )
    .orderBy(desc(sfSupportTickets.createdAt))
  return rows.map(mapTicket)
}

function todayUtcDateOnly(now: Date = new Date()): string {
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  const d = String(now.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export type OpenTicketInput = {
  kindKey: string
  fields: FormFieldDef[]
  rawValues: Record<string, string>
  openerUserId: string
  requesterUserId: string
  isStaff: boolean
  /** Injected for tests; defaults to Fleet door getShift. */
  getShiftDoor?: (shiftId: string) => Promise<FleetGetShiftDoorResult>
  now?: Date
}

export type OpenTicketResult =
  | { ok: true; ticket: SupportTicketRecord }
  | { ok: false; error: string }

async function gateShiftChangeOpen(input: {
  draft: {
    kindKey: string
    subjectKind: string
    subjectId: string
    payload: Record<string, string>
  }
  getShiftDoor?: (shiftId: string) => Promise<FleetGetShiftDoorResult>
  now?: Date
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (input.draft.kindKey !== SHIFT_CHANGE_KIND_KEY) return { ok: true }

  const shiftId = input.draft.subjectId.trim()
  if (input.draft.subjectKind !== 'shift' || !shiftId) {
    return { ok: false, error: 'Shift-change needs a shift.' }
  }

  const answers = parseShiftChangeAnswers(input.draft.payload)
  let fleetDoor: FleetGetShiftDoorResult
  let fleetThrown = false
  try {
    if (input.getShiftDoor) {
      fleetDoor = await input.getShiftDoor(shiftId)
    } else {
      fleetDoor = await getFleetShift(shiftId)
    }
  } catch {
    fleetThrown = true
    fleetDoor = { ok: false, reason: 'disabled' }
  }

  const existing = await listTicketsForSubjectInStore({
    subjectKind: 'shift',
    subjectId: shiftId,
  })
  const openTicketsForShift = existing.filter(
    (row) => row.kindKey === SHIFT_CHANGE_KIND_KEY,
  )

  return planShiftChangeOpen({
    today: todayUtcDateOnly(input.now),
    fleetDoor,
    fleetThrown,
    openTicketsForShift,
    formKind: answers.formKind,
    targetDriver: answers.targetDriver,
  })
}

/**
 * Open a ticket after planOpenTicket (+ shift-change gate) passes.
 * Creates the Forms submission for the requester, then inserts the ticket.
 * A refused plan writes nothing. Shared by the pack action and the public door.
 */
export async function openTicketInStore(input: OpenTicketInput): Promise<OpenTicketResult> {
  const kindKey = input.kindKey.trim()
  const kind = kindKey ? await getKindByKey(kindKey) : null
  const planned = planOpenTicket({
    kind,
    fields: input.fields,
    rawValues: input.rawValues,
    openerUserId: input.openerUserId,
    requesterUserId: input.requesterUserId,
    isStaff: input.isStaff,
    createdAt: input.now,
  })
  if (!planned.ok) return planned

  const shiftGate = await gateShiftChangeOpen({
    draft: planned.draft,
    getShiftDoor: input.getShiftDoor,
    now: input.now,
  })
  if (!shiftGate.ok) return shiftGate

  const submission = await createFormSubmissionForUser(
    planned.draft.requesterUserId,
    planned.draft.formDefinitionId,
    planned.draft.payload as FormSubmissionPayload,
  )
  if (!submission?.id) {
    return { ok: false, error: 'Could not store the form answers.' }
  }

  const id = newTicketId()
  await db.insert(sfSupportTickets).values({
    id,
    kindKey: planned.draft.kindKey,
    requesterUserId: planned.draft.requesterUserId,
    openedByUserId: planned.draft.openedByUserId,
    subjectKind: planned.draft.subjectKind,
    subjectId: planned.draft.subjectId,
    subjectLabel: planned.draft.subjectLabel,
    title: planned.draft.title,
    formSubmissionId: String(submission.id),
    status: planned.draft.status,
    assigneeUserId: planned.draft.assigneeUserId,
    priority: planned.draft.priority,
    dueAt: planned.draft.dueAt,
    resolvedAt: planned.draft.resolvedAt,
    resolutionNote: planned.draft.resolutionNote,
    createdAt: planned.draft.createdAt,
  })

  const rows = await db
    .select()
    .from(sfSupportTickets)
    .where(and(eq(sfSupportTickets.id, id)))
    .limit(1)
  const saved = rows[0]
  if (!saved) return { ok: false, error: 'Failed to open the request.' }
  const ticket = mapTicket(saved)

  const { emitSupportMailAfterWrite } = await import('./mail')
  const { publishSupportTicketOpened } = await import('./inbox-realtime')
  await emitSupportMailAfterWrite({ action: 'open', ticket, kind })
  await publishSupportTicketOpened({ ticketId: ticket.id, kindKey: ticket.kindKey })

  return { ok: true, ticket }
}
