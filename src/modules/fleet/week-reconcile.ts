/**
 * Booking-week reconcile (wave 8, first record type).
 * Compares already-normalized keys. Does not resolve plates or names,
 * and does not return a write plan.
 */

export type WeekShiftKey = {
  date: string
  vehicleKey: string
  driverKey: string
  status: string
}

/** Rental grid cells. Not shifts, and not compared to rental rows here. */
export type WeekRentalCell = {
  date: string
  vehicleKey: string
  label: string
}

export type WeekReconcileMismatch = {
  side: 'export' | 'starforge'
  reason: 'missing' | 'duplicate'
  date: string
  vehicleKey: string
  driverKey: string
  status: string
}

export type WeekReconcileResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateCells: number
  mismatches: WeekReconcileMismatch[]
}

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function normalizeShift(row: WeekShiftKey): WeekShiftKey {
  return {
    date: asTrimmed(row.date),
    vehicleKey: asTrimmed(row.vehicleKey),
    driverKey: asTrimmed(row.driverKey),
    status: asTrimmed(row.status),
  }
}

function cellKey(row: Pick<WeekShiftKey, 'date' | 'vehicleKey'>): string {
  return `${row.date}\0${row.vehicleKey}`
}

function sameShift(a: WeekShiftKey, b: WeekShiftKey): boolean {
  return (
    a.date === b.date &&
    a.vehicleKey === b.vehicleKey &&
    a.driverKey === b.driverKey &&
    a.status === b.status
  )
}

function emptyRefusal(): WeekReconcileResult {
  return {
    ok: false,
    error: 'Export is empty.',
    matched: 0,
    missingInStarforge: 0,
    missingInExport: 0,
    duplicateCells: 0,
    mismatches: [],
  }
}

/**
 * Compare one exported week to Starforge shift keys.
 * Rental cells are ignored so they are not counted as shifts.
 */
export function reconcileBookingWeek(input: {
  exportRows: readonly WeekShiftKey[]
  shifts: readonly WeekShiftKey[]
  rentals?: readonly WeekRentalCell[]
}): WeekReconcileResult {
  void input.rentals

  const exportRows = input.exportRows.map(normalizeShift)
  if (exportRows.length === 0) return emptyRefusal()

  const shifts = input.shifts.map(normalizeShift)
  const usedShift = new Set<number>()
  const mismatches: WeekReconcileMismatch[] = []
  let matched = 0
  let missingInStarforge = 0
  let duplicateCells = 0

  const seenCell = new Set<string>()
  for (const row of exportRows) {
    const key = cellKey(row)
    if (seenCell.has(key)) {
      duplicateCells += 1
      mismatches.push({ side: 'export', reason: 'duplicate', ...row })
      continue
    }
    seenCell.add(key)

    const found = shifts.findIndex((shift, index) => !usedShift.has(index) && sameShift(shift, row))
    if (found === -1) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }
    usedShift.add(found)
    matched += 1
  }

  let missingInExport = 0
  shifts.forEach((shift, index) => {
    if (usedShift.has(index)) return
    missingInExport += 1
    mismatches.push({ side: 'starforge', reason: 'missing', ...shift })
  })

  return {
    ok: true,
    matched,
    missingInStarforge,
    missingInExport,
    duplicateCells,
    mismatches,
  }
}
