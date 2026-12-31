/**
 * Item-request reconcile (Support S7 prelude, workwear).
 * Compares already-normalized sourceKey + userKey + category + item + size +
 * quantity + status. Does not read Forms, compare the clothing-type catalog,
 * resolve an item name, or return a write plan. Kind key is workwear. Stock
 * stays in Resources. Work reports, damages, service issues, and delay reports
 * are out of scope.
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

export type ItemRequestRowKey = {
  sourceKey: string
  userKey: string
  category: string
  item: string
  size: string
  quantity: number
  status: string
}

export type ItemRequestReconcileMismatch = {
  side: 'export' | 'starforge'
  reason: 'missing' | 'duplicate'
  sourceKey: string
  userKey: string
  category: string
  item: string
  size: string
  quantity: number
  status: string
}

export type ItemRequestReconcileResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateRows: number
  mismatches: ItemRequestReconcileMismatch[]
}

const VALID_STATUSES = new Set(['new', 'in_progress', 'waiting', 'done', 'rejected'])
const VALID_CATEGORIES = new Set(['clothing', 'equipment'])

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function normalizeItemRequest(row: ItemRequestRowKey): ItemRequestRowKey {
  return {
    sourceKey: asTrimmed(row.sourceKey),
    userKey: asTrimmed(row.userKey),
    category: asTrimmed(row.category),
    item: asTrimmed(row.item),
    size: asTrimmed(row.size),
    quantity: row.quantity,
    status: asTrimmed(row.status),
  }
}

/** Identity is the source key. One workwear request per export key. */
function rowKey(row: ItemRequestRowKey): string {
  return row.sourceKey
}

function hasRequiredKeys(row: ItemRequestRowKey): boolean {
  return row.sourceKey !== '' && row.userKey !== '' && row.item !== '' && row.size !== ''
}

function hasValidQuantity(quantity: number): boolean {
  return Number.isInteger(quantity) && quantity >= 1
}

function isComparable(row: ItemRequestRowKey): boolean {
  return (
    hasRequiredKeys(row) &&
    VALID_CATEGORIES.has(row.category) &&
    hasValidQuantity(row.quantity) &&
    VALID_STATUSES.has(row.status)
  )
}

function sameItemRequest(a: ItemRequestRowKey, b: ItemRequestRowKey): boolean {
  if (!isComparable(a) || !isComparable(b)) return false
  return (
    a.sourceKey === b.sourceKey &&
    a.userKey === b.userKey &&
    a.category === b.category &&
    a.item === b.item &&
    a.size === b.size &&
    a.quantity === b.quantity &&
    a.status === b.status
  )
}

function emptyRefusal(): ItemRequestReconcileResult {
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
 * Compare one workwear export to Starforge item-request tickets.
 * Work reports, damages, service issues, and delay reports are out of scope.
 */
export function reconcileItemRequest(input: {
  exportRows: readonly ItemRequestRowKey[]
  tickets: readonly ItemRequestRowKey[]
}): ItemRequestReconcileResult {
  const exportRows = input.exportRows.map(normalizeItemRequest)
  if (exportRows.length === 0) return emptyRefusal()

  const tickets = input.tickets.map(normalizeItemRequest)
  const usedTicket = new Set<number>()
  const mismatches: ItemRequestReconcileMismatch[] = []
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

    if (!isComparable(row)) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }

    const found = tickets.findIndex(
      (entry, index) => !usedTicket.has(index) && sameItemRequest(entry, row),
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
export function itemRequestReconcilePassed(
  result: ItemRequestReconcileResult,
): boolean {
  return supportReconcilePassed(result)
}

/** Joomla stays the system of record until this record type’s reconcile passes. */
export function itemRequestSystemOfRecord(
  result: ItemRequestReconcileResult | null,
): 'joomla' | 'starforge' {
  return supportSystemOfRecord(result)
}

/**
 * Import item-request rows from an export. Refused while reconcile
 * has not passed. This slice does not import Joomla rows even after a
 * pass. Writes nothing. Does not write Resources stock.
 */
export function importItemRequestRows(input: {
  reconcile: ItemRequestReconcileResult
  exportRows: readonly ItemRequestRowKey[]
  tickets: ItemRequestRowKey[]
}): SupportImportResult {
  return importSupportRows({
    recordType: 'item_request',
    reconcile: input.reconcile,
    exportRows: input.exportRows,
    tickets: input.tickets,
  })
}

/**
 * Write item-request rows from an export. Same gate as import:
 * refused while reconcile has not passed. Writes nothing.
 */
export function writeItemRequestRows(input: {
  reconcile: ItemRequestReconcileResult
  exportRows: readonly ItemRequestRowKey[]
  tickets: ItemRequestRowKey[]
}): SupportImportResult {
  return writeSupportRows({
    recordType: 'item_request',
    reconcile: input.reconcile,
    exportRows: input.exportRows,
    tickets: input.tickets,
  })
}
