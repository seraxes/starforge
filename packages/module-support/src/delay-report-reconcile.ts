/**
 * Delay-report reconcile (Support S7 prelude, delay_report).
 * Compares already-normalized sourceKey + userKey + depot + cargoKey +
 * customer + minutes + reason + status. Does not read Forms, resolve a depot
 * or customer name, compute a bonus, or return a write plan. Kind key is
 * delay_report. A bonus stays outside Tickets. Item requests, work reports,
 * damages, and service issues are out of scope.
 * Import and write are refused while this type’s reconcile has not passed.
 * This slice writes nothing even after a matching pass.
 */

import {
  importSupportRows,
  supportReconcilePassed,
  supportSystemOfRecord,
  writeSupportRows,
  type SupportImportResult,
} from './support-import-gate'

export type DelayReportRowKey = {
  sourceKey: string
  userKey: string
  depot: string
  cargoKey: string
  customer: string
  minutes: number
  reason: string
  status: string
}

export type DelayReportReconcileMismatch = {
  side: 'export' | 'starforge'
  reason: 'missing' | 'duplicate'
  sourceKey: string
  userKey: string
  depot: string
  cargoKey: string
  customer: string
  minutes: number
  reportReason: string
  status: string
}

export type DelayReportReconcileResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateRows: number
  mismatches: DelayReportReconcileMismatch[]
}

const VALID_STATUSES = new Set(['new', 'in_progress', 'waiting', 'done', 'rejected'])
const MIN_MINUTES = 1
const MAX_MINUTES = 1440

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function normalizeDelayReport(row: DelayReportRowKey): DelayReportRowKey {
  return {
    sourceKey: asTrimmed(row.sourceKey),
    userKey: asTrimmed(row.userKey),
    depot: asTrimmed(row.depot),
    cargoKey: asTrimmed(row.cargoKey),
    customer: asTrimmed(row.customer),
    minutes: row.minutes,
    reason: asTrimmed(row.reason),
    status: asTrimmed(row.status),
  }
}

/** Identity is the source key. One delay report per export key. */
function rowKey(row: DelayReportRowKey): string {
  return row.sourceKey
}

function hasRequiredKeys(row: DelayReportRowKey): boolean {
  return (
    row.sourceKey !== '' &&
    row.userKey !== '' &&
    row.depot !== '' &&
    row.cargoKey !== '' &&
    row.customer !== '' &&
    row.reason !== ''
  )
}

function hasValidMinutes(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= MIN_MINUTES && minutes <= MAX_MINUTES
}

function isComparable(row: DelayReportRowKey): boolean {
  return hasRequiredKeys(row) && hasValidMinutes(row.minutes) && VALID_STATUSES.has(row.status)
}

function sameDelayReport(a: DelayReportRowKey, b: DelayReportRowKey): boolean {
  if (!isComparable(a) || !isComparable(b)) return false
  return (
    a.sourceKey === b.sourceKey &&
    a.userKey === b.userKey &&
    a.depot === b.depot &&
    a.cargoKey === b.cargoKey &&
    a.customer === b.customer &&
    a.minutes === b.minutes &&
    a.reason === b.reason &&
    a.status === b.status
  )
}

function toMismatch(
  side: 'export' | 'starforge',
  reason: 'missing' | 'duplicate',
  row: DelayReportRowKey,
): DelayReportReconcileMismatch {
  return {
    side,
    reason,
    sourceKey: row.sourceKey,
    userKey: row.userKey,
    depot: row.depot,
    cargoKey: row.cargoKey,
    customer: row.customer,
    minutes: row.minutes,
    reportReason: row.reason,
    status: row.status,
  }
}

function emptyRefusal(): DelayReportReconcileResult {
  return {
    ok: false,
    error: 'Export is empty.',
    matched: 0,
    missingInStarforge: 0,
    missingInExport: 0,
    duplicateRows: 0,
    mismatches: [],
  }
}

/**
 * Compare one delay-report export to Starforge delay-report tickets.
 * Item requests, work reports, damages, and service issues are out of scope.
 */
export function reconcileDelayReport(input: {
  exportRows: readonly DelayReportRowKey[]
  tickets: readonly DelayReportRowKey[]
}): DelayReportReconcileResult {
  const exportRows = input.exportRows.map(normalizeDelayReport)
  if (exportRows.length === 0) return emptyRefusal()

  const tickets = input.tickets.map(normalizeDelayReport)
  const usedTicket = new Set<number>()
  const mismatches: DelayReportReconcileMismatch[] = []
  let matched = 0
  let missingInStarforge = 0
  let duplicateRows = 0

  const seenSource = new Set<string>()
  for (const row of exportRows) {
    const key = rowKey(row)
    if (seenSource.has(key)) {
      duplicateRows += 1
      mismatches.push(toMismatch('export', 'duplicate', row))
      continue
    }
    seenSource.add(key)

    if (!isComparable(row)) {
      missingInStarforge += 1
      mismatches.push(toMismatch('export', 'missing', row))
      continue
    }

    const found = tickets.findIndex(
      (entry, index) => !usedTicket.has(index) && sameDelayReport(entry, row),
    )
    if (found === -1) {
      missingInStarforge += 1
      mismatches.push(toMismatch('export', 'missing', row))
      continue
    }
    usedTicket.add(found)
    matched += 1
  }

  let missingInExport = 0
  tickets.forEach((entry, index) => {
    if (usedTicket.has(index)) return
    missingInExport += 1
    mismatches.push(toMismatch('starforge', 'missing', entry))
  })

  return {
    ok: true,
    matched,
    missingInStarforge,
    missingInExport,
    duplicateRows,
    mismatches,
  }
}

/**
 * Reconcile passes only when the comparer ran and every row matched.
 * A mismatch, duplicate, empty export, or miss keeps Joomla as the
 * system of record.
 */
export function delayReportReconcilePassed(
  result: DelayReportReconcileResult,
): boolean {
  return supportReconcilePassed(result)
}

/** Joomla stays the system of record until this record type’s reconcile passes. */
export function delayReportSystemOfRecord(
  result: DelayReportReconcileResult | null,
): 'joomla' | 'starforge' {
  return supportSystemOfRecord(result)
}

/**
 * Import delay-report rows from an export. Refused while reconcile
 * has not passed. This slice does not import Joomla rows even after a
 * pass. Writes nothing. Does not compute a bonus.
 */
export function importDelayReportRows(input: {
  reconcile: DelayReportReconcileResult
  exportRows: readonly DelayReportRowKey[]
  tickets: DelayReportRowKey[]
}): SupportImportResult {
  return importSupportRows({
    recordType: 'delay_report',
    reconcile: input.reconcile,
    exportRows: input.exportRows,
    tickets: input.tickets,
  })
}

/**
 * Write delay-report rows from an export. Same gate as import:
 * refused while reconcile has not passed. Writes nothing.
 */
export function writeDelayReportRows(input: {
  reconcile: DelayReportReconcileResult
  exportRows: readonly DelayReportRowKey[]
  tickets: DelayReportRowKey[]
}): SupportImportResult {
  return writeSupportRows({
    recordType: 'delay_report',
    reconcile: input.reconcile,
    exportRows: input.exportRows,
    tickets: input.tickets,
  })
}
