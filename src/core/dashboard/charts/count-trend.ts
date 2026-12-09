import type { DashboardStatsResult } from '../types'
import {
  applyBucketCounts,
  daySeriesBuckets,
  monthSeriesBuckets,
  type SeriesPoint,
} from './series'

/** Rolling comparison window for pack count-trend cards. */
export const COUNT_TREND_WINDOW_DAYS = 30
/** Monthly area / sparkline horizon. */
export const COUNT_TREND_MONTH_COUNT = 12
/** Daily sparkline horizon (current window detail). */
export const COUNT_TREND_DAY_COUNT = 14

export type CountTrendSnapshot = {
  windowDays: number
  current: number
  prior: number
  months: SeriesPoint[]
  recentDays: SeriesPoint[]
}

export type AssembleCountTrendInput = {
  now?: Date
  windowDays?: number
  monthCount?: number
  dayCount?: number
  current: number
  prior: number
  monthRows: readonly { key: string; value: number }[]
  dayRows: readonly { key: string; value: number }[]
}

function asCount(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0
}

/**
 * Pure assembler for pack count-trend cards (Forms / Email / Media).
 * Callers supply window totals and bucketed series rows; this fills the chart series.
 */
export function assembleCountTrend(input: AssembleCountTrendInput): CountTrendSnapshot {
  const now = input.now ?? new Date()
  const windowDays = input.windowDays ?? COUNT_TREND_WINDOW_DAYS
  const monthCount = input.monthCount ?? COUNT_TREND_MONTH_COUNT
  const dayCount = input.dayCount ?? COUNT_TREND_DAY_COUNT
  const months = monthSeriesBuckets(now, monthCount)
  const recentDays = daySeriesBuckets(now, dayCount)

  return {
    windowDays,
    current: asCount(input.current),
    prior: asCount(input.prior),
    months: applyBucketCounts(
      months,
      input.monthRows.map((row) => ({ key: row.key, value: asCount(row.value) })),
    ),
    recentDays: applyBucketCounts(
      recentDays,
      input.dayRows.map((row) => ({ key: row.key, value: asCount(row.value) })),
    ),
  }
}

/** Soft-fail / unavailable → null so widgets never invent zeros from an error. */
export function countTrendSnapshotFromResult(
  result: DashboardStatsResult<CountTrendSnapshot>,
): CountTrendSnapshot | null {
  if (!result.ok) return null
  return result.data
}
