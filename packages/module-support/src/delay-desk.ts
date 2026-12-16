/**
 * Pure delay-desk reply planner.
 * The delay desk is the inbox for kind delay_report — not a second app.
 * Status write stays on the desk (no redirect). Tests need no database.
 */

import type { SupportTicketStatus } from './ticket-rules'

export const DELAY_REPORT_KIND_KEY = 'delay_report'

export const DELAY_DESK_TABS = [
  'submitted',
  'forwarded',
  'accepted',
  'rejected',
  'all',
] as const

export type DelayDeskTab = (typeof DELAY_DESK_TABS)[number]

export const DELAY_DESK_BASE_PATH = '/admin/support/delay'

/** Tab → ticket status. `waiting` is not a tab. `all` includes every delay report. */
export const DELAY_TAB_STATUS: Record<
  Exclude<DelayDeskTab, 'all'>,
  SupportTicketStatus
> = {
  submitted: 'new',
  forwarded: 'in_progress',
  accepted: 'done',
  rejected: 'rejected',
}

const STATUS_TO_TAB: Partial<Record<SupportTicketStatus, DelayDeskTab>> = {
  new: 'submitted',
  in_progress: 'forwarded',
  done: 'accepted',
  rejected: 'rejected',
}

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

export function isDelayDeskTab(raw: unknown): raw is DelayDeskTab {
  return (DELAY_DESK_TABS as readonly string[]).includes(asTrimmed(raw))
}

export function delayTabForStatus(status: unknown): DelayDeskTab | null {
  const key = asTrimmed(status) as SupportTicketStatus
  return STATUS_TO_TAB[key] ?? null
}

export type DelayDeskTicket = {
  id: string
  kindKey: string
  status: string
}

export function delayReportsOnly<T extends { kindKey: string }>(
  tickets: readonly T[],
): T[] {
  return tickets.filter(
    (row) => asTrimmed(row.kindKey) === DELAY_REPORT_KIND_KEY,
  )
}

export function ticketsForDelayTab<T extends { kindKey: string; status: string }>(
  tickets: readonly T[],
  tab: DelayDeskTab,
): T[] {
  const delays = delayReportsOnly(tickets)
  if (tab === 'all') return delays
  const status = DELAY_TAB_STATUS[tab]
  return delays.filter((row) => asTrimmed(row.status) === status)
}

export type DelayDeskCounts = {
  submitted: number
  forwarded: number
  accepted: number
  rejected: number
  all: number
}

export function countDelayDeskTabs<T extends { kindKey: string; status: string }>(
  tickets: readonly T[],
): DelayDeskCounts {
  const delays = delayReportsOnly(tickets)
  return {
    submitted: delays.filter((r) => asTrimmed(r.status) === 'new').length,
    forwarded: delays.filter((r) => asTrimmed(r.status) === 'in_progress').length,
    accepted: delays.filter((r) => asTrimmed(r.status) === 'done').length,
    rejected: delays.filter((r) => asTrimmed(r.status) === 'rejected').length,
    all: delays.length,
  }
}

/** Same sentence a redirect flash would show after a delay status write. */
export function confirmationForDelayStatus(nextStatus: unknown): string {
  const status = asTrimmed(nextStatus)
  switch (status) {
    case 'new':
      return 'Marked as submitted.'
    case 'in_progress':
      return 'Marked as forwarded.'
    case 'done':
      return 'Marked as accepted.'
    case 'rejected':
      return 'Marked as rejected.'
    case 'waiting':
      return 'Marked as waiting.'
    default:
      return 'Status updated.'
  }
}

export function clampPage(page: number, pageSize: number, total: number): number {
  const size = Math.max(1, Math.floor(pageSize) || 1)
  const maxPage = Math.max(1, Math.ceil(Math.max(0, total) / size) || 1)
  const raw = Math.floor(page)
  if (!Number.isFinite(raw) || raw < 1) return 1
  return Math.min(raw, maxPage)
}

export function pageSlice<T>(rows: readonly T[], page: number, pageSize: number): T[] {
  const size = Math.max(1, Math.floor(pageSize) || 1)
  const p = Math.max(1, Math.floor(page) || 1)
  const start = (p - 1) * size
  return rows.slice(start, start + size)
}

export function buildDelayDeskUrl(input: {
  tab: DelayDeskTab
  cardPage: number
  logPage: number
  basePath?: string
}): string {
  const base = (input.basePath ?? DELAY_DESK_BASE_PATH).replace(/\/$/, '')
  const params = new URLSearchParams()
  params.set('tab', input.tab)
  params.set('page', String(input.cardPage))
  params.set('logPage', String(input.logPage))
  return `${base}?${params.toString()}`
}

export type DelayDeskLogEntry = {
  id: string
  ticketId: string
  type: string
  body: string
  createdAt: Date
}

export type DelayDeskWriteReply<TTicket extends DelayDeskTicket> = {
  confirmation: string
  reportId: string
  counts: DelayDeskCounts
  revision: number
  /** Report left the open tab — card page rebuilt without it. */
  leftTab: boolean
  /** Cards for the (clamped) card page after the write. */
  cards: TTicket[]
  cardPage: number
  /** When leftTab is false, the single replaced card (same id). */
  replacedCard: TTicket | null
  log: DelayDeskLogEntry[]
  logPage: number
  deskUrl: string
}

/**
 * Plan the delay-desk reply after a status write.
 * Pass the tickets *after* the write, the open tab, page size, page numbers,
 * previous revision, and the full log for the desk (or for the report).
 * Does not touch a database.
 */
export function planDelayDeskAfterStatusWrite<TTicket extends DelayDeskTicket>(input: {
  tab: DelayDeskTab
  pageSize: number
  cardPage: number
  logPage: number
  previousRevision: number
  tickets: readonly TTicket[]
  reportId: string
  nextStatus: unknown
  /** Full log rows to page (newest-first or caller order). */
  logEntries?: readonly DelayDeskLogEntry[]
  basePath?: string
}): DelayDeskWriteReply<TTicket> {
  const reportId = asTrimmed(input.reportId)
  const tab = input.tab
  const pageSize = Math.max(1, Math.floor(input.pageSize) || 1)
  const previousRevision =
    typeof input.previousRevision === 'number' && Number.isFinite(input.previousRevision)
      ? Math.max(0, Math.floor(input.previousRevision))
      : 0
  const revision = previousRevision + 1

  const counts = countDelayDeskTabs(input.tickets)
  const tabRows = ticketsForDelayTab(input.tickets, tab)
  const report = input.tickets.find((row) => asTrimmed(row.id) === reportId) ?? null
  const matchesTab =
    report != null &&
    (tab === 'all' || delayTabForStatus(report.status) === tab)

  const leftTab = !matchesTab

  let cardPage = clampPage(input.cardPage, pageSize, tabRows.length)
  const cards = pageSlice(tabRows, cardPage, pageSize)
  // Re-clamp if slice empty after leave (e.g. last card on last page).
  if (cards.length === 0 && tabRows.length > 0) {
    cardPage = clampPage(cardPage, pageSize, tabRows.length)
  }
  const finalCards = pageSlice(tabRows, cardPage, pageSize)

  const logAll = [...(input.logEntries ?? [])]
  let logPage = clampPage(input.logPage, pageSize, logAll.length)
  let log = pageSlice(logAll, logPage, pageSize)
  if (log.length === 0 && logAll.length > 0) {
    logPage = clampPage(logPage, pageSize, logAll.length)
    log = pageSlice(logAll, logPage, pageSize)
  }

  const replacedCard =
    !leftTab && report ? (report as TTicket) : null

  return {
    confirmation: confirmationForDelayStatus(input.nextStatus),
    reportId,
    counts,
    revision,
    leftTab,
    cards: finalCards,
    cardPage,
    replacedCard,
    log,
    logPage,
    deskUrl: buildDelayDeskUrl({
      tab,
      cardPage,
      logPage,
      basePath: input.basePath,
    }),
  }
}
