/**
 * Home-run reconcile (wave 8, home-run claim).
 * Compares already-normalized shift + users + return date + both legs + status.
 * Does not resolve driver names or shift dates, recompute amounts, or return a write plan.
 */

export type HomeRunRowKey = {
  shiftKey: string
  tookUserKey: string
  returnUserKey: string
  returnDate: string
  leg1Km: number
  leg1FreeKm: number
  leg1Rate: number
  leg1Amount: number
  leg2Km: number
  leg2FreeKm: number
  leg2Rate: number
  leg2Amount: number
  status: string
}

export type HomeRunReconcileMismatch = {
  side: 'export' | 'starforge'
  reason: 'missing' | 'duplicate'
  shiftKey: string
  tookUserKey: string
  returnUserKey: string
  returnDate: string
  leg1Km: number
  leg1FreeKm: number
  leg1Rate: number
  leg1Amount: number
  leg2Km: number
  leg2FreeKm: number
  leg2Rate: number
  leg2Amount: number
  status: string
}

export type HomeRunReconcileResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateRows: number
  mismatches: HomeRunReconcileMismatch[]
}

const VALID_STATUSES = new Set(['pending', 'approved', 'denied'])

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function asNumber(raw: unknown): number {
  const n = Number(raw)
  return Number.isFinite(n) ? n : 0
}

function normalizeHomeRun(row: HomeRunRowKey): HomeRunRowKey {
  return {
    shiftKey: asTrimmed(row.shiftKey),
    tookUserKey: asTrimmed(row.tookUserKey),
    returnUserKey: asTrimmed(row.returnUserKey),
    returnDate: asTrimmed(row.returnDate),
    leg1Km: asNumber(row.leg1Km),
    leg1FreeKm: asNumber(row.leg1FreeKm),
    leg1Rate: asNumber(row.leg1Rate),
    leg1Amount: asNumber(row.leg1Amount),
    leg2Km: asNumber(row.leg2Km),
    leg2FreeKm: asNumber(row.leg2FreeKm),
    leg2Rate: asNumber(row.leg2Rate),
    leg2Amount: asNumber(row.leg2Amount),
    status: asTrimmed(row.status),
  }
}

/** Identity is the shift key. One claim per shift. */
function rowKey(row: HomeRunRowKey): string {
  return row.shiftKey
}

function hasRequiredKeys(row: HomeRunRowKey): boolean {
  return (
    row.shiftKey !== '' &&
    row.tookUserKey !== '' &&
    row.returnUserKey !== '' &&
    row.returnDate !== ''
  )
}

function sameHomeRun(a: HomeRunRowKey, b: HomeRunRowKey): boolean {
  if (!hasRequiredKeys(a) || !hasRequiredKeys(b)) return false
  if (!VALID_STATUSES.has(a.status) || !VALID_STATUSES.has(b.status)) return false
  return (
    a.shiftKey === b.shiftKey &&
    a.tookUserKey === b.tookUserKey &&
    a.returnUserKey === b.returnUserKey &&
    a.returnDate === b.returnDate &&
    a.leg1Km === b.leg1Km &&
    a.leg1FreeKm === b.leg1FreeKm &&
    a.leg1Rate === b.leg1Rate &&
    a.leg1Amount === b.leg1Amount &&
    a.leg2Km === b.leg2Km &&
    a.leg2FreeKm === b.leg2FreeKm &&
    a.leg2Rate === b.leg2Rate &&
    a.leg2Amount === b.leg2Amount &&
    a.status === b.status
  )
}

function emptyRefusal(): HomeRunReconcileResult {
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
 * Compare one home-run export to Starforge home-run claims.
 * Rentals, shifts, leave, and holidays are out of scope.
 */
export function reconcileHomeRun(input: {
  exportRows: readonly HomeRunRowKey[]
  claims: readonly HomeRunRowKey[]
}): HomeRunReconcileResult {
  const exportRows = input.exportRows.map(normalizeHomeRun)
  if (exportRows.length === 0) return emptyRefusal()

  const claims = input.claims.map(normalizeHomeRun)
  const usedClaim = new Set<number>()
  const mismatches: HomeRunReconcileMismatch[] = []
  let matched = 0
  let missingInStarforge = 0
  let duplicateRows = 0

  const seenShift = new Set<string>()
  for (const row of exportRows) {
    const key = rowKey(row)
    if (seenShift.has(key)) {
      duplicateRows += 1
      mismatches.push({ side: 'export', reason: 'duplicate', ...row })
      continue
    }
    seenShift.add(key)

    if (!hasRequiredKeys(row) || !VALID_STATUSES.has(row.status)) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }

    const found = claims.findIndex(
      (entry, index) => !usedClaim.has(index) && sameHomeRun(entry, row),
    )
    if (found === -1) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }
    usedClaim.add(found)
    matched += 1
  }

  let missingInExport = 0
  claims.forEach((entry, index) => {
    if (usedClaim.has(index)) return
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
