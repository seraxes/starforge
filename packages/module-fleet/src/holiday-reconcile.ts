/**
 * Holiday reconcile (wave 8, holiday record type).
 * Compares already-normalized kind + date-identity rows. Does not resolve
 * labels, expand Easter offsets onto calendar dates, or return a write plan.
 */

export type HolidayRowKey = {
  kind: string
  month: number
  day: number
  onceDate: string
  easterOffset: number
}

export type HolidayReconcileMismatch = {
  side: 'export' | 'starforge'
  reason: 'missing' | 'duplicate'
  kind: string
  month: number
  day: number
  onceDate: string
  easterOffset: number
}

export type HolidayReconcileResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateRows: number
  mismatches: HolidayReconcileMismatch[]
}

const VALID_KINDS = new Set(['annual', 'once', 'easter'])

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function asNumber(raw: unknown): number {
  const n = Number(raw)
  return Number.isFinite(n) ? n : 0
}

function normalizeHoliday(row: HolidayRowKey): HolidayRowKey {
  return {
    kind: asTrimmed(row.kind),
    month: asNumber(row.month),
    day: asNumber(row.day),
    onceDate: asTrimmed(row.onceDate),
    easterOffset: asNumber(row.easterOffset),
  }
}

function rowKey(row: HolidayRowKey): string {
  if (row.kind === 'annual') return `annual\0${row.month}\0${row.day}`
  if (row.kind === 'once') return `once\0${row.onceDate}`
  if (row.kind === 'easter') return `easter\0${row.easterOffset}`
  return `other\0${row.kind}\0${row.month}\0${row.day}\0${row.onceDate}\0${row.easterOffset}`
}

function sameHoliday(a: HolidayRowKey, b: HolidayRowKey): boolean {
  if (!VALID_KINDS.has(a.kind) || a.kind !== b.kind) return false
  if (a.kind === 'annual') return a.month === b.month && a.day === b.day
  if (a.kind === 'once') return a.onceDate === b.onceDate
  return a.easterOffset === b.easterOffset
}

function emptyRefusal(): HolidayReconcileResult {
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
 * Compare one holiday export to Starforge holiday keys.
 * Leave, shifts, and rentals are out of scope.
 */
export function reconcileHoliday(input: {
  exportRows: readonly HolidayRowKey[]
  holidays: readonly HolidayRowKey[]
}): HolidayReconcileResult {
  const exportRows = input.exportRows.map(normalizeHoliday)
  if (exportRows.length === 0) return emptyRefusal()

  const holidays = input.holidays.map(normalizeHoliday)
  const usedHoliday = new Set<number>()
  const mismatches: HolidayReconcileMismatch[] = []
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

    if (!VALID_KINDS.has(row.kind)) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }

    const found = holidays.findIndex(
      (entry, index) => !usedHoliday.has(index) && sameHoliday(entry, row),
    )
    if (found === -1) {
      missingInStarforge += 1
      mismatches.push({ side: 'export', reason: 'missing', ...row })
      continue
    }
    usedHoliday.add(found)
    matched += 1
  }

  let missingInExport = 0
  holidays.forEach((entry, index) => {
    if (usedHoliday.has(index)) return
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
