/**
 * Pure Support ticket open / My-requests rules.
 * Store / actions call these; unit tests hit this module without a database.
 *
 * Answers stay in Forms. Support stores definition id + submission id only.
 * Subject is a snapshot of submitted vehicle / shift text.
 * Shift-change Fleet checks live in shift-change-rules (called after this plan).
 */

import type { FormFieldDef } from '@/modules/forms/api'
import { evaluateAndValidateFields } from '@/modules/forms/api'

import {
  isSupportWhoMayOpen,
  kindsForNewTicket,
  type SupportWhoMayOpen,
} from './kind-rules'

export { kindsForNewTicket }

export const SUPPORT_TICKET_STATUSES = [
  'new',
  'in_progress',
  'waiting',
  'done',
  'rejected',
] as const

export type SupportTicketStatus = (typeof SUPPORT_TICKET_STATUSES)[number]

export const SUPPORT_TICKET_PRIORITIES = ['normal', 'urgent'] as const

export type SupportTicketPriority = (typeof SUPPORT_TICKET_PRIORITIES)[number]

/** Subject snapshot kinds written on open (plain text; not Fleet ids). */
export const SUPPORT_SUBJECT_KINDS = ['vehicle', 'shift'] as const

export type SupportSubjectKind = (typeof SUPPORT_SUBJECT_KINDS)[number] | ''

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

export type SupportKindForOpen = {
  key: string
  label: string
  enabled: boolean
  formDefinitionId: string
  whoMayOpen: SupportWhoMayOpen | string
  dueHours: number
}

/**
 * Who may open this kind.
 * - staff: member refused; staff allowed
 * - driver: member allowed; staff may open for another person
 * - both: member allowed; staff may open for another person
 */
export function mayOpenKind(input: {
  whoMayOpen: unknown
  forAnotherPerson: boolean
  isStaff: boolean
}): { ok: true } | { ok: false; error: string } {
  const who = asTrimmed(input.whoMayOpen)
  if (!isSupportWhoMayOpen(who)) {
    return { ok: false, error: 'This kind cannot be opened.' }
  }

  if (input.forAnotherPerson) {
    if (!input.isStaff) {
      return { ok: false, error: 'You cannot open a request for another person.' }
    }
    // Staff may open a driver kind or a both kind for another person.
    // Staff-only kinds are also staff-openable for another person.
    return { ok: true }
  }

  if (who === 'staff') {
    if (!input.isStaff) {
      return { ok: false, error: 'Only staff may open this kind of request.' }
    }
    return { ok: true }
  }

  // driver | both — the member may open for themselves.
  return { ok: true }
}

/**
 * Subject snapshot from validated payload.
 * Non-empty `vehicle` wins; else non-empty `shift`; else empty.
 * Copies the submitted text into subject id and label. Does not call Fleet.
 */
export function subjectSnapshotFromPayload(payload: Record<string, string>): {
  subjectKind: SupportSubjectKind
  subjectId: string
  subjectLabel: string
} {
  const vehicle = asTrimmed(payload.vehicle)
  if (vehicle) {
    return { subjectKind: 'vehicle', subjectId: vehicle, subjectLabel: vehicle }
  }
  const shift = asTrimmed(payload.shift)
  if (shift) {
    return { subjectKind: 'shift', subjectId: shift, subjectLabel: shift }
  }
  return { subjectKind: '', subjectId: '', subjectLabel: '' }
}

export type OpenTicketDraft = {
  kindKey: string
  requesterUserId: string
  openedByUserId: string
  subjectKind: SupportSubjectKind
  subjectId: string
  subjectLabel: string
  title: string
  formDefinitionId: string
  status: 'new'
  assigneeUserId: ''
  priority: 'normal'
  dueAt: Date
  resolvedAt: null
  resolutionNote: ''
  createdAt: Date
  payload: Record<string, string>
}

/**
 * Plan an open. Refuses unknown / disabled / empty-form / who-may-open /
 * validation failures. A refused plan writes nothing (caller must not write).
 */
export function planOpenTicket(input: {
  kind: SupportKindForOpen | null | undefined
  fields: FormFieldDef[]
  rawValues: Record<string, string>
  openerUserId: unknown
  requesterUserId: unknown
  isStaff: boolean
  createdAt?: Date
  /** Override evaluate (tests). Defaults to Forms public-door helper. */
  evaluateFields?: (
    fields: FormFieldDef[],
    rawValues: Record<string, string>,
  ) => { values: Record<string, string>; error?: string }
}): { ok: true; draft: OpenTicketDraft } | { ok: false; error: string } {
  const openerUserId = asTrimmed(input.openerUserId)
  const requesterUserId = asTrimmed(input.requesterUserId)
  if (!openerUserId) return { ok: false, error: 'Sign in to open a request.' }
  if (!requesterUserId) return { ok: false, error: 'Requester is required.' }

  const kind = input.kind
  if (!kind || !asTrimmed(kind.key)) {
    return { ok: false, error: 'Unknown request kind.' }
  }
  if (!kind.enabled) {
    return { ok: false, error: 'This request kind is disabled.' }
  }

  const forAnotherPerson = requesterUserId !== openerUserId
  const allowed = mayOpenKind({
    whoMayOpen: kind.whoMayOpen,
    forAnotherPerson,
    isStaff: input.isStaff,
  })
  if (!allowed.ok) return allowed

  const formDefinitionId = asTrimmed(kind.formDefinitionId)
  if (!formDefinitionId) {
    return { ok: false, error: 'This request kind has no form.' }
  }

  const evaluate = input.evaluateFields ?? evaluateAndValidateFields
  const evaluated = evaluate(input.fields ?? [], input.rawValues ?? {})
  if (evaluated.error) {
    return { ok: false, error: evaluated.error }
  }

  const payload = evaluated.values
  const subject = subjectSnapshotFromPayload(payload)
  const createdAt = input.createdAt ?? new Date()
  const dueHours =
    typeof kind.dueHours === 'number' && Number.isFinite(kind.dueHours)
      ? Math.max(0, Math.floor(kind.dueHours))
      : 24
  const dueAt = new Date(createdAt.getTime() + dueHours * 60 * 60 * 1000)

  return {
    ok: true,
    draft: {
      kindKey: asTrimmed(kind.key),
      requesterUserId,
      openedByUserId: openerUserId,
      subjectKind: subject.subjectKind,
      subjectId: subject.subjectId,
      subjectLabel: subject.subjectLabel,
      title: asTrimmed(kind.label) || asTrimmed(kind.key),
      formDefinitionId,
      status: 'new',
      assigneeUserId: '',
      priority: 'normal',
      dueAt,
      resolvedAt: null,
      resolutionNote: '',
      createdAt,
      payload,
    },
  }
}

/**
 * My requests: rows whose requester is the session user.
 * A query param does not change the requester — pass the session user id only.
 */
export function ticketsForRequester<T extends { requesterUserId: string }>(
  rows: readonly T[],
  sessionUserId: unknown,
): T[] {
  const uid = asTrimmed(sessionUserId)
  if (!uid) return []
  return rows.filter((row) => asTrimmed(row.requesterUserId) === uid)
}

/** Open = status other than done and rejected. */
export function isOpenTicketStatus(status: unknown): boolean {
  const value = asTrimmed(status)
  return value !== 'done' && value !== 'rejected'
}

/**
 * Leaving page: requester’s tickets that are still open.
 * Reuses ticketsForRequester, then drops done / rejected. Tickets only — no notes.
 */
export function openTicketsForRequester<
  T extends { requesterUserId: string; status: string },
>(rows: readonly T[], userId: unknown): T[] {
  return ticketsForRequester(rows, userId).filter((row) => isOpenTicketStatus(row.status))
}
