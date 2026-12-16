/**
 * Pure Support entry / status / assign / withdraw / inbox filter rules.
 * Store / actions call these; unit tests hit this module without a database.
 *
 * Support owns the thread. A status change does not write another pack’s tables
 * from these pure helpers. Shift-change Fleet cancel/reassign is planned in
 * shift-change-rules and run by the store before the ticket write.
 */

import {
  isSupportKindStatus,
  type SupportKindStatus,
} from './kind-rules'
import type { SupportTicketStatus } from './ticket-rules'

export const SUPPORT_ENTRY_TYPES = ['reply', 'note', 'status', 'assign'] as const

export type SupportEntryType = (typeof SUPPORT_ENTRY_TYPES)[number]

export const WORKWEAR_KIND_KEY = 'workwear'
export const WORKWEAR_WITHDRAW_REASON = 'Withdrawn'

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function normalizeMediaIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const item of raw) {
    const id = asTrimmed(item)
    if (id) out.push(id)
  }
  return out
}

export function isSupportEntryType(raw: unknown): raw is SupportEntryType {
  return (SUPPORT_ENTRY_TYPES as readonly string[]).includes(asTrimmed(raw))
}

/** Requester My requests: reply and status only. Notes are never shown. */
export function entriesVisibleToRequester<T extends { type: string }>(
  entries: readonly T[],
): T[] {
  return entries.filter((entry) => {
    const type = asTrimmed(entry.type)
    return type === 'reply' || type === 'status'
  })
}

/**
 * Overdue: status is not done and not rejected, and dueAt is before `now`.
 * Shows as a chip. Does not escalate or reassign.
 */
export function isTicketOverdue(
  ticket: { status: string; dueAt: Date | null | undefined },
  now: Date,
): boolean {
  const status = asTrimmed(ticket.status)
  if (status === 'done' || status === 'rejected') return false
  if (!ticket.dueAt) return false
  const due =
    ticket.dueAt instanceof Date ? ticket.dueAt : new Date(ticket.dueAt)
  if (Number.isNaN(due.getTime())) return false
  return due.getTime() < now.getTime()
}

export type InboxFilterInput = {
  mine?: boolean
  unassigned?: boolean
  kind?: unknown
  status?: unknown
  overdue?: boolean
  staffUserId?: unknown
  now?: Date
}

/** Inbox search-param filters. Pure — no database. */
export function filterInboxTickets<
  T extends {
    kindKey: string
    status: string
    assigneeUserId: string
    dueAt: Date | null | undefined
  },
>(tickets: readonly T[], filters: InboxFilterInput): T[] {
  const kind = asTrimmed(filters.kind)
  const status = asTrimmed(filters.status)
  const staffUserId = asTrimmed(filters.staffUserId)
  const now = filters.now ?? new Date()

  return tickets.filter((ticket) => {
    if (filters.mine) {
      if (!staffUserId || asTrimmed(ticket.assigneeUserId) !== staffUserId) {
        return false
      }
    }
    if (filters.unassigned) {
      if (asTrimmed(ticket.assigneeUserId) !== '') return false
    }
    if (kind && asTrimmed(ticket.kindKey) !== kind) return false
    if (status && asTrimmed(ticket.status) !== status) return false
    if (filters.overdue && !isTicketOverdue(ticket, now)) return false
    return true
  })
}

export type StatusChangeDraft = {
  status: SupportTicketStatus
  resolutionNote: string
  resolvedAt: Date | null
  entryBody: string
}

/**
 * Plan a status change. Empty reject reason → refuse (no write).
 * Done may carry an empty note. Done/rejected stores resolvedAt.
 * Only staff may reopen a done/rejected ticket; reopen clears resolvedAt.
 * A member reopen writes nothing. Member status writes are refused.
 */
export function planStatusChange(input: {
  currentStatus: unknown
  nextStatus: unknown
  reason?: unknown
  isStaff: boolean
  now?: Date
}): { ok: true; draft: StatusChangeDraft } | { ok: false; error: string } {
  if (!input.isStaff) {
    return { ok: false, error: 'Only staff may change ticket status.' }
  }

  const current = asTrimmed(input.currentStatus)
  const next = asTrimmed(input.nextStatus)
  if (!isSupportKindStatus(next)) {
    return { ok: false, error: 'Unknown status.' }
  }

  const reason = asTrimmed(input.reason)
  if (next === 'rejected' && !reason) {
    return { ok: false, error: 'A reject reason is required.' }
  }

  const now = input.now ?? new Date()
  const closing = next === 'done' || next === 'rejected'
  const resolutionNote = closing ? reason : ''
  // Closing stores resolvedAt. Reopen and open→open clear it.
  const nextResolvedAt: Date | null = closing ? now : null

  return {
    ok: true,
    draft: {
      status: next as SupportKindStatus,
      resolutionNote,
      resolvedAt: nextResolvedAt,
      entryBody: next === 'rejected' ? reason : next === 'done' ? reason : next,
    },
  }
}

export type AssignDraft = {
  assigneeUserId: string
  entryBody: string
}

/** Assign. Empty assignee is unassigned. Member refused. */
export function planAssign(input: {
  assigneeUserId?: unknown
  isStaff: boolean
}): { ok: true; draft: AssignDraft } | { ok: false; error: string } {
  if (!input.isStaff) {
    return { ok: false, error: 'Only staff may assign a ticket.' }
  }
  const assigneeUserId = asTrimmed(input.assigneeUserId)
  return {
    ok: true,
    draft: {
      assigneeUserId,
      entryBody: assigneeUserId || '',
    },
  }
}

export type ReplyOrNoteDraft = {
  type: 'reply' | 'note'
  body: string
  mediaIds: string[]
}

/** Reply (public) or note (internal). Media ids optional. Member refused. */
export function planReplyOrNote(input: {
  type: unknown
  body?: unknown
  mediaIds?: unknown
  isStaff: boolean
}): { ok: true; draft: ReplyOrNoteDraft } | { ok: false; error: string } {
  if (!input.isStaff) {
    return { ok: false, error: 'Only staff may reply or add a note.' }
  }
  const type = asTrimmed(input.type)
  if (type !== 'reply' && type !== 'note') {
    return { ok: false, error: 'Unknown entry type.' }
  }
  return {
    ok: true,
    draft: {
      type,
      body: asTrimmed(input.body),
      mediaIds: normalizeMediaIds(input.mediaIds),
    },
  }
}

export type WithdrawDraft = {
  status: 'rejected'
  resolutionNote: typeof WORKWEAR_WITHDRAW_REASON
  resolvedAt: Date
  entryBody: typeof WORKWEAR_WITHDRAW_REASON
}

/**
 * Requester may withdraw their own workwear ticket only while status is new.
 * Sets rejected + reason Withdrawn. Any other kind, or not-new, is refused.
 */
export function planWorkwearWithdraw(input: {
  kindKey: unknown
  status: unknown
  requesterUserId: unknown
  sessionUserId: unknown
  now?: Date
}): { ok: true; draft: WithdrawDraft } | { ok: false; error: string } {
  const sessionUserId = asTrimmed(input.sessionUserId)
  const requesterUserId = asTrimmed(input.requesterUserId)
  if (!sessionUserId) {
    return { ok: false, error: 'Sign in to withdraw a request.' }
  }
  if (sessionUserId !== requesterUserId) {
    return { ok: false, error: 'You can only withdraw your own request.' }
  }
  if (asTrimmed(input.kindKey) !== WORKWEAR_KIND_KEY) {
    return { ok: false, error: 'Only a workwear request can be withdrawn.' }
  }
  if (asTrimmed(input.status) !== 'new') {
    return { ok: false, error: 'Only a new workwear request can be withdrawn.' }
  }
  const now = input.now ?? new Date()
  return {
    ok: true,
    draft: {
      status: 'rejected',
      resolutionNote: WORKWEAR_WITHDRAW_REASON,
      resolvedAt: now,
      entryBody: WORKWEAR_WITHDRAW_REASON,
    },
  }
}

/** Member reopen of a done/rejected ticket — always refuse. */
export function mayMemberReopen(input: {
  currentStatus: unknown
  isStaff: boolean
}): { ok: true } | { ok: false; error: string } {
  const status = asTrimmed(input.currentStatus)
  if ((status === 'done' || status === 'rejected') && !input.isStaff) {
    return { ok: false, error: 'Only staff may reopen a closed ticket.' }
  }
  return { ok: true }
}
