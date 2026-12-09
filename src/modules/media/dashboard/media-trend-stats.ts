import 'server-only'

import type { DashboardStatsResult } from '@/core/dashboard'
import {
  COUNT_TREND_DAY_COUNT,
  COUNT_TREND_MONTH_COUNT,
  COUNT_TREND_WINDOW_DAYS,
  assembleCountTrend,
  type CountTrendSnapshot,
} from '@/core/dashboard/charts/count-trend'
import {
  daySeriesBuckets,
  monthSeriesBuckets,
  utcDayStart,
  utcMonthStart,
} from '@/core/dashboard/charts/series'

const DAY_MS = 24 * 60 * 60_000

/**
 * Media upload trend for `media.trend` — `sf_media_assets.created_at` windows.
 * Soft-fails when the library is unreachable.
 */
export async function loadMediaTrendStats(
  now = new Date(),
): Promise<DashboardStatsResult<CountTrendSnapshot>> {
  try {
    const { pool } = await import('@/core/db')

    const windowStart = new Date(now.getTime() - COUNT_TREND_WINDOW_DAYS * DAY_MS)
    const priorStart = new Date(windowStart.getTime() - COUNT_TREND_WINDOW_DAYS * DAY_MS)
    const months = monthSeriesBuckets(now, COUNT_TREND_MONTH_COUNT)
    const recentDays = daySeriesBuckets(now, COUNT_TREND_DAY_COUNT)
    const monthStart = utcMonthStart(months[0]?.key ?? '1970-01')
    const dayStart = utcDayStart(recentDays[0]?.key ?? '1970-01-01')

    const windowResult = await pool.query<{ current: number; prior: number }>(
      `SELECT
         COUNT(*) FILTER (WHERE created_at >= $1 AND created_at <= $2)::int AS current,
         COUNT(*) FILTER (WHERE created_at >= $3 AND created_at < $1)::int AS prior
       FROM sf_media_assets`,
      [windowStart, now, priorStart],
    )

    const monthResult = await pool.query<{ key: string; value: number }>(
      `SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS key,
              COUNT(*)::int AS value
       FROM sf_media_assets
       WHERE created_at >= $1 AND created_at <= $2
       GROUP BY 1`,
      [monthStart, now],
    )

    const dayResult = await pool.query<{ key: string; value: number }>(
      `SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS key,
              COUNT(*)::int AS value
       FROM sf_media_assets
       WHERE created_at >= $1 AND created_at <= $2
       GROUP BY 1`,
      [dayStart, now],
    )

    const windows = windowResult.rows[0]

    return {
      ok: true,
      data: assembleCountTrend({
        now,
        current: Number(windows?.current ?? 0),
        prior: Number(windows?.prior ?? 0),
        monthRows: monthResult.rows.map((row) => ({
          key: String(row.key),
          value: Number(row.value) || 0,
        })),
        dayRows: dayResult.rows.map((row) => ({
          key: String(row.key),
          value: Number(row.value) || 0,
        })),
      }),
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Media trend dashboard query failed'
    console.error('[dashboard] media.trend stats failed', error)
    return {
      ok: false,
      error: message,
      status: 'error',
    }
  }
}
