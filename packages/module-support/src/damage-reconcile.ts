/**
 * Damage reconcile (Support S7 prelude, damage).
 * Compares already-normalized sourceKey + userKey + vehicleKey + shiftKey +
 * date + amount. Does not read Forms, compare report/photo Media ids, parse
 * money, or return a write plan. Kind key is damage. No status machine.
 * Service issues, work reports, item requests, and delay reports are out of
 * scope.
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

export type DamageRowKey = {
  sourceKey: string
  userKey: string
  vehicleKey: string
  shiftKey: string
  date: string
  amount: string
}

export type DamageReconcileMismatch = {
  side: 'export' | 'starforge'
  reason: 'missing' | 'duplicate'
  sourceKey: string
  userKey: string
  vehicleKey: string
  shiftKey: string
  date: string
  amount: string
}

export type DamageReconcileResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateRows: number
  mismatches: DamageReconcileMismatch[]
}

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function normalizeDamage(row: DamageRowKey): DamageRowKey {
  return {
    sourceKey: asTrimmed(row.sourceKey),
    userKey: asTrimmed(row.userKey),
    vehicleKey: asTrimmed(row.vehicleKey),
    shiftKey: asTrimmed(row.shiftKey),
    date: asTrimmed(row.date),
    amount: asTrimmed(row.amount),
  }
}

/** Identity is the source key. One damage per export key. */
function rowKey(row: DamageRowKey): string {
  return row.sourceKey
}

function hasRequiredKeys(row: DamageRowKey): boolean {
  return (
    row.sourceKey !== '' &&
    row.userKey !== '' &&
    row.vehicleKey !== '' &&
    row.shiftKey !== '' &&
    row.date !== '' &&
    row.amount !== ''
  )
}

function sameDamage(a: DamageRowKey, b: DamageRowKey): boolean {
  if (!hasRequiredKeys(a) || !hasRequiredKeys(b)) return false
  return (
    a.sourceKey === b.sourceKey &&
    a.userKey === b.userKey &&
    a.vehicleKey === b.vehicleKey &&
    a.shiftKey === b.shiftKey &&
    a.date === b.date &&
    a.amount === b.amount
  )
}

function emptyRefusal(): DamageReconcileResult {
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
 * Compare one damage export to Starforge damage tickets.
 * Service issues, work reports, item requests, and delay reports are out of scope.
 */
export function reconcileDamage(input: {
  exportRows: readonly DamageRowKey[]
  tickets: readonly DamageRowKey[]
}): DamageReconcileResult {
  const exportRows = input.exportRows.map(normalizeDamage)
  if (exportRows.length === 0) return emptyRefusal()

  const tickets = input.tickets.map(normalizeDamage)
  const usedTicket = new Set<number>()
  const mismatches: DamageReconcileMismatch[] = []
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

    if (!hasRequiredKeys(row)) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }

    const found = tickets.findIndex(
      (entry, index) => !usedTicket.has(index) && sameDamage(entry, row),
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
export function damageReconcilePassed(result: DamageReconcileResult): boolean {
  return supportReconcilePassed(result)
}

/** Joomla stays the system of record until this record type’s reconcile passes. */
export function damageSystemOfRecord(
  result: DamageReconcileResult | null,
): 'joomla' | 'starforge' {
  return supportSystemOfRecord(result)
}

/**
 * Import damage rows from an export. Refused while reconcile has not
 * passed. This slice does not import Joomla rows even after a pass.
 * Writes nothing.
 */
export function importDamageRows(input: {
  reconcile: DamageReconcileResult
  exportRows: readonly DamageRowKey[]
  tickets: DamageRowKey[]
}): SupportImportResult {
  return importSupportRows({
    recordType: 'damage',
    reconcile: input.reconcile,
    exportRows: input.exportRows,
    tickets: input.tickets,
  })
}

/**
 * Write damage rows from an export. Same gate as import:
 * refused while reconcile has not passed. Writes nothing.
 */
export function writeDamageRows(input: {
  reconcile: DamageReconcileResult
  exportRows: readonly DamageRowKey[]
  tickets: DamageRowKey[]
}): SupportImportResult {
  return writeSupportRows({
    recordType: 'damage',
    reconcile: input.reconcile,
    exportRows: input.exportRows,
    tickets: input.tickets,
  })
}
