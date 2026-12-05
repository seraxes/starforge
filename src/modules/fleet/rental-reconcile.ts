/**
 * Rental reconcile (wave 8, rental cell).
 * Compares already-normalized date + vehicleKey + companyKey + label + note.
 * Does not resolve plates or company names, and does not return a write plan.
 */

export type RentalRowKey = {
  date: string
  vehicleKey: string
  companyKey: string
  label: string
  note: string
}

export type RentalReconcileMismatch = {
  side: 'export' | 'starforge'
  reason: 'missing' | 'duplicate'
  date: string
  vehicleKey: string
  companyKey: string
  label: string
  note: string
}

export type RentalReconcileResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateRows: number
  mismatches: RentalReconcileMismatch[]
}

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function normalizeRental(row: RentalRowKey): RentalRowKey {
  return {
    date: asTrimmed(row.date),
    vehicleKey: asTrimmed(row.vehicleKey),
    companyKey: asTrimmed(row.companyKey),
    label: asTrimmed(row.label),
    note: asTrimmed(row.note),
  }
}

/** Cell identity is date + vehicleKey. */
function cellKey(row: RentalRowKey): string {
  return `${row.date}\0${row.vehicleKey}`
}

function sameRental(a: RentalRowKey, b: RentalRowKey): boolean {
  if (a.date === '' || a.vehicleKey === '' || b.date === '' || b.vehicleKey === '') {
    return false
  }
  return (
    a.date === b.date &&
    a.vehicleKey === b.vehicleKey &&
    a.companyKey === b.companyKey &&
    a.label === b.label &&
    a.note === b.note
  )
}

function emptyRefusal(): RentalReconcileResult {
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
 * Compare one rental export to Starforge rental cells.
 * Rental companies, holidays, leave, and shifts are out of scope.
 */
export function reconcileRental(input: {
  exportRows: readonly RentalRowKey[]
  rentals: readonly RentalRowKey[]
}): RentalReconcileResult {
  const exportRows = input.exportRows.map(normalizeRental)
  if (exportRows.length === 0) return emptyRefusal()

  const rentals = input.rentals.map(normalizeRental)
  const usedRental = new Set<number>()
  const mismatches: RentalReconcileMismatch[] = []
  let matched = 0
  let missingInStarforge = 0
  let duplicateRows = 0

  const seenCell = new Set<string>()
  for (const row of exportRows) {
    const key = cellKey(row)
    if (seenCell.has(key)) {
      duplicateRows += 1
      mismatches.push({ side: 'export', reason: 'duplicate', ...row })
      continue
    }
    seenCell.add(key)

    if (row.date === '' || row.vehicleKey === '') {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }

    const found = rentals.findIndex(
      (entry, index) => !usedRental.has(index) && sameRental(entry, row),
    )
    if (found === -1) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }
    usedRental.add(found)
    matched += 1
  }

  let missingInExport = 0
  rentals.forEach((entry, index) => {
    if (usedRental.has(index)) return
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
