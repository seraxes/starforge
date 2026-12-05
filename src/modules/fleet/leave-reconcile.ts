/**
 * Leave reconcile (wave 8, leave record type).
 * Compares already-normalized date + userKey rows. Does not resolve names,
 * and does not return a write plan.
 */

export type LeaveRowKey = {
  date: string
  userKey: string
}

export type LeaveReconcileMismatch = {
  side: 'export' | 'starforge'
  reason: 'missing' | 'duplicate'
  date: string
  userKey: string
}

export type LeaveReconcileResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateRows: number
  mismatches: LeaveReconcileMismatch[]
}

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function normalizeLeave(row: LeaveRowKey): LeaveRowKey {
  return {
    date: asTrimmed(row.date),
    userKey: asTrimmed(row.userKey),
  }
}

function rowKey(row: LeaveRowKey): string {
  return `${row.date}\0${row.userKey}`
}

function sameLeave(a: LeaveRowKey, b: LeaveRowKey): boolean {
  return a.date === b.date && a.userKey === b.userKey
}

function emptyRefusal(): LeaveReconcileResult {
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
 * Compare one leave export to Starforge leave keys.
 * Shifts, holidays, and rentals are out of scope.
 */
export function reconcileLeave(input: {
  exportRows: readonly LeaveRowKey[]
  leave: readonly LeaveRowKey[]
}): LeaveReconcileResult {
  const exportRows = input.exportRows.map(normalizeLeave)
  if (exportRows.length === 0) return emptyRefusal()

  const leave = input.leave.map(normalizeLeave)
  const usedLeave = new Set<number>()
  const mismatches: LeaveReconcileMismatch[] = []
  let matched = 0
  let missingInStarforge = 0
  let duplicateRows = 0

  const seenRow = new Set<string>()
  for (const row of exportRows) {
    const key = rowKey(row)
    if (seenRow.has(key)) {
      duplicateRows += 1
      mismatches.push({ side: 'export', reason: 'duplicate', ...row })
      continue
    }
    seenRow.add(key)

    const found = leave.findIndex((entry, index) => !usedLeave.has(index) && sameLeave(entry, row))
    if (found === -1) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }
    usedLeave.add(found)
    matched += 1
  }

  let missingInExport = 0
  leave.forEach((entry, index) => {
    if (usedLeave.has(index)) return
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
