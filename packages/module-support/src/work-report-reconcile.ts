/**
 * Work-report reconcile (Support S7 prelude, work_problem).
 * Compares already-normalized sourceKey + userKey + note + status. Does not
 * read Forms, compare photo Media ids, or return a write plan. Kind key is
 * work_problem. No vehicle. Damages, service issues, item requests, and delay
 * reports are out of scope.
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

export type WorkReportRowKey = {
  sourceKey: string
  userKey: string
  note: string
  status: string
}

export type WorkReportReconcileMismatch = {
  side: 'export' | 'starforge'
  reason: 'missing' | 'duplicate'
  sourceKey: string
  userKey: string
  note: string
  status: string
}

export type WorkReportReconcileResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateRows: number
  mismatches: WorkReportReconcileMismatch[]
}

const VALID_STATUSES = new Set(['new', 'in_progress', 'waiting', 'done', 'rejected'])

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function normalizeWorkReport(row: WorkReportRowKey): WorkReportRowKey {
  return {
    sourceKey: asTrimmed(row.sourceKey),
    userKey: asTrimmed(row.userKey),
    note: asTrimmed(row.note),
    status: asTrimmed(row.status),
  }
}

/** Identity is the source key. One work problem per export key. */
function rowKey(row: WorkReportRowKey): string {
  return row.sourceKey
}

function hasRequiredKeys(row: WorkReportRowKey): boolean {
  return row.sourceKey !== '' && row.userKey !== '' && row.note !== ''
}

function sameWorkReport(a: WorkReportRowKey, b: WorkReportRowKey): boolean {
  if (!hasRequiredKeys(a) || !hasRequiredKeys(b)) return false
  if (!VALID_STATUSES.has(a.status) || !VALID_STATUSES.has(b.status)) return false
  return (
    a.sourceKey === b.sourceKey &&
    a.userKey === b.userKey &&
    a.note === b.note &&
    a.status === b.status
  )
}

function emptyRefusal(): WorkReportReconcileResult {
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
 * Compare one work_problem export to Starforge work-report tickets.
 * Damages, service issues, item requests, and delay reports are out of scope.
 */
export function reconcileWorkReport(input: {
  exportRows: readonly WorkReportRowKey[]
  tickets: readonly WorkReportRowKey[]
}): WorkReportReconcileResult {
  const exportRows = input.exportRows.map(normalizeWorkReport)
  if (exportRows.length === 0) return emptyRefusal()

  const tickets = input.tickets.map(normalizeWorkReport)
  const usedTicket = new Set<number>()
  const mismatches: WorkReportReconcileMismatch[] = []
  let matched = 0
  let missingInStarforge = 0
  let duplicateRows = 0

  const seenSource = new Set<string>()
  for (const row of exportRows) {
    const key = rowKey(row)
    if (seenSource.has(key)) {
      duplicateRows += 1
      mismatches.push({ side: 'export', reason: 'duplicate', ...row })
      continue
    }
    seenSource.add(key)

    if (!hasRequiredKeys(row) || !VALID_STATUSES.has(row.status)) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }

    const found = tickets.findIndex(
      (entry, index) => !usedTicket.has(index) && sameWorkReport(entry, row),
    )
    if (found === -1) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }
    usedTicket.add(found)
    matched += 1
  }

  let missingInExport = 0
  tickets.forEach((entry, index) => {
    if (usedTicket.has(index)) return
    missingInExport += 1
    mismatches.push({ side: 'starforge', reason: 'missing', ...entry })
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
export function workReportReconcilePassed(
  result: WorkReportReconcileResult,
): boolean {
  return supportReconcilePassed(result)
}

/** Joomla stays the system of record until this record type’s reconcile passes. */
export function workReportSystemOfRecord(
  result: WorkReportReconcileResult | null,
): 'joomla' | 'starforge' {
  return supportSystemOfRecord(result)
}

/**
 * Import work-report rows from an export. Refused while reconcile
 * has not passed. This slice does not import Joomla rows even after a
 * pass. Writes nothing.
 */
export function importWorkReportRows(input: {
  reconcile: WorkReportReconcileResult
  exportRows: readonly WorkReportRowKey[]
  tickets: WorkReportRowKey[]
}): SupportImportResult {
  return importSupportRows({
    recordType: 'work_report',
    reconcile: input.reconcile,
    exportRows: input.exportRows,
    tickets: input.tickets,
  })
}

/**
 * Write work-report rows from an export. Same gate as import:
 * refused while reconcile has not passed. Writes nothing.
 */
export function writeWorkReportRows(input: {
  reconcile: WorkReportReconcileResult
  exportRows: readonly WorkReportRowKey[]
  tickets: WorkReportRowKey[]
}): SupportImportResult {
  return writeSupportRows({
    recordType: 'work_report',
    reconcile: input.reconcile,
    exportRows: input.exportRows,
    tickets: input.tickets,
  })
}
