/**
 * Pure Support shift-change open / accept / list / home-summary rules.
 * Store and door call these; unit tests hit this module without a database.
 *
 * Fleet owns the shift. Support owns the ticket. Accepting a drop plans
 * cancel; accepting a handoff plans reassign. Reject plans no Fleet call.
 * Support does not write a Fleet table and does not import Fleet shift-rules.
 */

import { isTicketOverdue } from './entry-rules'
import {
  SUPPORT_SUBJECT_KINDS,
  type SupportSubjectKind,
  type SupportTicketStatus,
} from './ticket-rules'

export const SHIFT_CHANGE_KIND_KEY = 'shift_change'
export const SHIFT_CHANGE_LOCK_DAYS = 14

/** Occupying statuses a shift-change ticket may open against (mirrors Fleet). */
export const SHIFT_CHANGE_OCCUPYING_STATUSES = [
  'sent',
  'accepted',
  'accepted_changed',
  'accepted_changed_params',
  'accepted_no_tour',
  'awaiting_transfer',
] as const

export type ShiftChangeFormKind = 'drop' | 'handoff'

export type FleetGetShiftDoorResult =
  | { ok: true; value: { id: string; date: string; status: string } | null }
  | { ok: false; reason: 'disabled' }

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function parseDateOnly(raw: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(asTrimmed(raw))
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return null
  }
  const d = new Date(Date.UTC(year, month - 1, day))
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null
  }
  return d
}

function formatDateOnly(d: Date): string {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function addDays(dateOnly: string, days: number): string | null {
  const d = parseDateOnly(dateOnly)
  if (!d) return null
  d.setUTCDate(d.getUTCDate() + days)
  return formatDateOnly(d)
}

export function isShiftChangeFormKind(raw: unknown): raw is ShiftChangeFormKind {
  const value = asTrimmed(raw)
  return value === 'drop' || value === 'handoff'
}

export function isOpenSupportTicketStatus(status: unknown): boolean {
  const value = asTrimmed(status)
  return value !== 'done' && value !== 'rejected'
}

export function parseShiftChangeAnswers(payload: Record<string, unknown> | null | undefined): {
  formKind: string
  targetDriver: string
} {
  const row = payload && typeof payload === 'object' ? payload : {}
  return {
    formKind: asTrimmed(row.kind),
    targetDriver: asTrimmed(row.target_driver),
  }
}

/**
 * Plan a shift-change open. Pure — no database and no Fleet import.
 * Fleet disabled, missing shift, or a thrown Fleet read is refused by the caller
 * before write (pass `{ ok: false, reason: 'disabled' }` or `fleetThrown: true`).
 */
export function planShiftChangeOpen(input: {
  today: string
  fleetDoor: FleetGetShiftDoorResult
  fleetThrown?: boolean
  openTicketsForShift: ReadonlyArray<{ status: string }>
  formKind: unknown
  targetDriver: unknown
}): { ok: true; formKind: ShiftChangeFormKind; targetDriver: string } | { ok: false; error: string } {
  if (input.fleetThrown) {
    return { ok: false, error: 'Fleet could not be reached.' }
  }
  if (!input.fleetDoor.ok) {
    return { ok: false, error: 'Fleet is disabled.' }
  }

  const shift = input.fleetDoor.value
  if (!shift) {
    return { ok: false, error: 'Shift not found.' }
  }

  const status = asTrimmed(shift.status)
  if (
    !(SHIFT_CHANGE_OCCUPYING_STATUSES as readonly string[]).includes(status)
  ) {
    return {
      ok: false,
      error: 'Only an occupying shift can open a shift-change request.',
    }
  }

  const unlockDate = addDays(input.today, SHIFT_CHANGE_LOCK_DAYS)
  if (!unlockDate || !parseDateOnly(shift.date)) {
    return { ok: false, error: 'Invalid shift date.' }
  }
  // Inside the cancel lock: date on or before today + 14. Later → driver can cancel without a ticket.
  if (shift.date > unlockDate) {
    return {
      ok: false,
      error: 'This shift is outside the cancel lock. Cancel it in Fleet instead.',
    }
  }

  const hasOpen = input.openTicketsForShift.some((row) =>
    isOpenSupportTicketStatus(row.status),
  )
  if (hasOpen) {
    return {
      ok: false,
      error: 'This shift already has an open shift-change request.',
    }
  }

  if (!isShiftChangeFormKind(input.formKind)) {
    return { ok: false, error: 'Choose drop or handoff.' }
  }
  const formKind = asTrimmed(input.formKind) as ShiftChangeFormKind
  const targetDriver = asTrimmed(input.targetDriver)
  if (formKind === 'handoff' && !targetDriver) {
    return { ok: false, error: 'Handoff needs a target driver.' }
  }

  return { ok: true, formKind, targetDriver }
}

/**
 * Plan the Fleet call for a staff status write on a shift-change ticket.
 * Reject → none. Done + drop → cancel. Done + handoff → reassign.
 * Does not call Fleet; the store runs cancel/reassign before the ticket write.
 */
export function planShiftChangeFleetSideEffect(input: {
  nextStatus: unknown
  formKind: unknown
  targetDriver: unknown
}):
  | { call: 'none' }
  | { call: 'cancel' }
  | { call: 'reassign'; newDriverUserId: string }
  | { ok: false; error: string } {
  const nextStatus = asTrimmed(input.nextStatus)
  if (nextStatus === 'rejected') {
    return { call: 'none' }
  }
  if (nextStatus !== 'done') {
    return { call: 'none' }
  }

  if (!isShiftChangeFormKind(input.formKind)) {
    return { ok: false, error: 'Shift-change answers are missing drop or handoff.' }
  }
  const formKind = asTrimmed(input.formKind) as ShiftChangeFormKind
  if (formKind === 'drop') {
    return { call: 'cancel' }
  }

  const targetDriver = asTrimmed(input.targetDriver)
  if (!targetDriver) {
    return { ok: false, error: 'Handoff needs a target driver.' }
  }
  return { call: 'reassign', newDriverUserId: targetDriver }
}

/**
 * List tickets for one subject. Unknown kind / empty id refused.
 * Known kinds: vehicle, shift. Caller strips notes before returning.
 */
export function planListTicketsForSubject<
  T extends { subjectKind: string; subjectId: string },
>(input: {
  subjectKind: unknown
  subjectId: unknown
  tickets: readonly T[]
}): { ok: true; tickets: T[] } | { ok: false; error: string } {
  const subjectKind = asTrimmed(input.subjectKind)
  const subjectId = asTrimmed(input.subjectId)
  if (!subjectId) {
    return { ok: false, error: 'Subject id is required.' }
  }
  if (!(SUPPORT_SUBJECT_KINDS as readonly string[]).includes(subjectKind)) {
    return { ok: false, error: 'Unknown subject kind.' }
  }
  const kind = subjectKind as SupportSubjectKind
  return {
    ok: true,
    tickets: input.tickets.filter(
      (row) =>
        asTrimmed(row.subjectKind) === kind && asTrimmed(row.subjectId) === subjectId,
    ),
  }
}

export type SupportHomeSummaryCounts = {
  open: number
  overdue: number
  unassigned: number
}

/** Counts only — not a Company home page. Kept for callers that need the bag. */
export function planHomeSummary(
  tickets: ReadonlyArray<{
    status: SupportTicketStatus | string
    dueAt: Date | null | undefined
    assigneeUserId: string
  }>,
  now: Date = new Date(),
): SupportHomeSummaryCounts {
  let open = 0
  let overdue = 0
  let unassigned = 0
  for (const ticket of tickets) {
    if (!isOpenSupportTicketStatus(ticket.status)) continue
    open += 1
    if (isTicketOverdue(ticket, now)) overdue += 1
    if (asTrimmed(ticket.assigneeUserId) === '') unassigned += 1
  }
  return { open, overdue, unassigned }
}

export type SupportHomeSummaryRow = {
  key: string
  label: string
  count: number
  href: string
  tone: 'default' | 'warning'
}

/**
 * Company home rows: new (status new), overdue (warning), unassigned (open, no
 * assignee). Keeps planHomeSummary for the count bag; this maps the door rows.
 */
export function planHomeSummaryRows(
  tickets: ReadonlyArray<{
    status: SupportTicketStatus | string
    dueAt: Date | null | undefined
    assigneeUserId: string
  }>,
  now: Date = new Date(),
): SupportHomeSummaryRow[] {
  let neu = 0
  let overdue = 0
  let unassigned = 0
  for (const ticket of tickets) {
    const status = asTrimmed(ticket.status)
    if (status === 'new') neu += 1
    if (!isOpenSupportTicketStatus(status)) continue
    if (isTicketOverdue(ticket, now)) overdue += 1
    if (asTrimmed(ticket.assigneeUserId) === '') unassigned += 1
  }
  return [
    {
      key: 'support.new',
      label: 'New tickets',
      count: neu,
      href: '/admin/support?status=new',
      tone: 'default',
    },
    {
      key: 'support.overdue',
      label: 'Overdue tickets',
      count: overdue,
      href: '/admin/support?overdue=1',
      tone: 'warning',
    },
    {
      key: 'support.unassigned',
      label: 'Unassigned',
      count: unassigned,
      href: '/admin/support?unassigned=1',
      tone: 'default',
    },
  ]
}
