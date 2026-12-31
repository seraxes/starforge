/**
 * Service-issue reconcile (Support S7 prelude, vehicle_fault).
 * Compares already-normalized sourceKey + vehicleKey + type + note + status.
 * Does not read Forms, compare photos, or return a write plan.
 * Kind key is vehicle_fault. Damages, work reports, item requests, delay
 * reports, and shift-change are out of scope.
 * Import and write are refused while this type’s reconcile has not passed.
 * After a pass, slice 2 writes closed vehicle_fault tickets.
 */

import {
  importServiceIssueExport,
  type ImportedServiceIssueTicket,
  type ServiceIssueExportFile,
  type ServiceIssueExportRow,
  type ServiceIssueImportResult,
} from './service-issue-import'
import {
  supportReconcilePassed,
  supportSystemOfRecord,
} from './support-import-gate'

export type ServiceIssueRowKey = {
  sourceKey: string
  vehicleKey: string
  type: string
  note: string
  status: string
}

export type ServiceIssueReconcileMismatch = {
  side: 'export' | 'starforge'
  reason: 'missing' | 'duplicate'
  sourceKey: string
  vehicleKey: string
  type: string
  note: string
  status: string
}

export type ServiceIssueReconcileResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateRows: number
  mismatches: ServiceIssueReconcileMismatch[]
}

const VALID_TYPES = new Set([
  'missing_phone',
  'faulty_phone',
  'missing_fuel_card',
  'check_engine',
  'accident',
  'other',
  'washer_fluid',
  'wiper',
  'tire_wear',
  'adblue',
  'supply_other',
])

const VALID_STATUSES = new Set(['new', 'in_progress', 'waiting', 'done', 'rejected'])

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function normalizeServiceIssue(row: ServiceIssueRowKey): ServiceIssueRowKey {
  return {
    sourceKey: asTrimmed(row.sourceKey),
    vehicleKey: asTrimmed(row.vehicleKey),
    type: asTrimmed(row.type),
    note: asTrimmed(row.note),
    status: asTrimmed(row.status),
  }
}

/** Identity is the source key. One fault per export key. */
function rowKey(row: ServiceIssueRowKey): string {
  return row.sourceKey
}

function hasRequiredKeys(row: ServiceIssueRowKey): boolean {
  return row.sourceKey !== '' && row.vehicleKey !== '' && row.note !== ''
}

function sameServiceIssue(a: ServiceIssueRowKey, b: ServiceIssueRowKey): boolean {
  if (!hasRequiredKeys(a) || !hasRequiredKeys(b)) return false
  if (!VALID_TYPES.has(a.type) || !VALID_TYPES.has(b.type)) return false
  if (!VALID_STATUSES.has(a.status) || !VALID_STATUSES.has(b.status)) return false
  return (
    a.sourceKey === b.sourceKey &&
    a.vehicleKey === b.vehicleKey &&
    a.type === b.type &&
    a.note === b.note &&
    a.status === b.status
  )
}

function emptyRefusal(): ServiceIssueReconcileResult {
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
 * Compare one vehicle_fault export to Starforge service-issue tickets.
 * Damages, work reports, item requests, delay reports, and shift-change are out of scope.
 */
export function reconcileServiceIssue(input: {
  exportRows: readonly ServiceIssueRowKey[]
  tickets: readonly ServiceIssueRowKey[]
}): ServiceIssueReconcileResult {
  const exportRows = input.exportRows.map(normalizeServiceIssue)
  if (exportRows.length === 0) return emptyRefusal()

  const tickets = input.tickets.map(normalizeServiceIssue)
  const usedTicket = new Set<number>()
  const mismatches: ServiceIssueReconcileMismatch[] = []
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

    if (!hasRequiredKeys(row) || !VALID_TYPES.has(row.type) || !VALID_STATUSES.has(row.status)) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }

    const found = tickets.findIndex(
      (entry, index) => !usedTicket.has(index) && sameServiceIssue(entry, row),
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
export function serviceIssueReconcilePassed(
  result: ServiceIssueReconcileResult,
): boolean {
  return supportReconcilePassed(result)
}

/** Joomla stays the system of record until this record type’s reconcile passes. */
export function serviceIssueSystemOfRecord(
  result: ServiceIssueReconcileResult | null,
): 'joomla' | 'starforge' {
  return supportSystemOfRecord(result)
}

/**
 * Import service-issue rows from a real export. Refused while reconcile
 * has not passed. After a pass, writes closed vehicle_fault tickets.
 * A replay of the same sourceKey does not insert a second ticket.
 */
export function importServiceIssueRows(input: {
  reconcile: ServiceIssueReconcileResult
  exportRows: readonly (ServiceIssueRowKey | ServiceIssueExportRow)[]
  tickets: ImportedServiceIssueTicket[]
  files?: readonly ServiceIssueExportFile[]
  mediaIdsByPath?: Readonly<Record<string, string>>
}): ServiceIssueImportResult {
  return importServiceIssueExport({
    reconcile: input.reconcile,
    exportRows: input.exportRows,
    tickets: input.tickets,
    files: input.files,
    mediaIdsByPath: input.mediaIdsByPath,
  })
}

/**
 * Write service-issue rows from an export. Same gate as import:
 * refused while reconcile has not passed.
 */
export function writeServiceIssueRows(input: {
  reconcile: ServiceIssueReconcileResult
  exportRows: readonly (ServiceIssueRowKey | ServiceIssueExportRow)[]
  tickets: ImportedServiceIssueTicket[]
  files?: readonly ServiceIssueExportFile[]
  mediaIdsByPath?: Readonly<Record<string, string>>
}): ServiceIssueImportResult {
  return importServiceIssueRows(input)
}
