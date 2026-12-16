/**
 * Rental-company reconcile (wave 8, rental company catalog).
 * Compares already-normalized name + published rows. Does not resolve ids,
 * compare rental cells, or return a write plan.
 */

export type RentalCompanyRowKey = {
  name: string
  published: boolean
}

export type RentalCompanyReconcileMismatch = {
  side: 'export' | 'starforge'
  reason: 'missing' | 'duplicate'
  name: string
  published: boolean
}

export type RentalCompanyReconcileResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateRows: number
  mismatches: RentalCompanyReconcileMismatch[]
}

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function asPublished(raw: unknown): boolean {
  return raw === true
}

function normalizeCompany(row: RentalCompanyRowKey): RentalCompanyRowKey {
  return {
    name: asTrimmed(row.name),
    published: asPublished(row.published),
  }
}

/** Name is the identity; published is part of the match, not a second company. */
function rowKey(row: RentalCompanyRowKey): string {
  return row.name
}

function sameCompany(a: RentalCompanyRowKey, b: RentalCompanyRowKey): boolean {
  if (a.name === '' || b.name === '') return false
  return a.name === b.name && a.published === b.published
}

function emptyRefusal(): RentalCompanyReconcileResult {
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
 * Compare one rental-company export to Starforge rental companies.
 * Rentals, holidays, leave, and shifts are out of scope.
 */
export function reconcileRentalCompany(input: {
  exportRows: readonly RentalCompanyRowKey[]
  companies: readonly RentalCompanyRowKey[]
}): RentalCompanyReconcileResult {
  const exportRows = input.exportRows.map(normalizeCompany)
  if (exportRows.length === 0) return emptyRefusal()

  const companies = input.companies.map(normalizeCompany)
  const usedCompany = new Set<number>()
  const mismatches: RentalCompanyReconcileMismatch[] = []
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

    if (row.name === '') {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }

    const found = companies.findIndex(
      (entry, index) => !usedCompany.has(index) && sameCompany(entry, row),
    )
    if (found === -1) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }
    usedCompany.add(found)
    matched += 1
  }

  let missingInExport = 0
  companies.forEach((entry, index) => {
    if (usedCompany.has(index)) return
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
