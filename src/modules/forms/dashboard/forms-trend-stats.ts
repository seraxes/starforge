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
 * Forms submissions trend for `forms.trend` — 30d vs prior, monthly area, daily sparkline.
 * Soft-fails when the submissions store is unreachable.
 */
export async function loadFormsTrendStats(
  now = new Date(),
): Promise<DashboardStatsResult<CountTrendSnapshot>> {
  try {
    const { sql } = await import('drizzle-orm')
    const { db } = await import('@/core/db')
    const { sfFormSubmissions } = await import('../schema')

    const windowStart = new Date(now.getTime() - COUNT_TREND_WINDOW_DAYS * DAY_MS)
    const priorStart = new Date(windowStart.getTime() - COUNT_TREND_WINDOW_DAYS * DAY_MS)
    const months = monthSeriesBuckets(now, COUNT_TREND_MONTH_COUNT)
    const recentDays = daySeriesBuckets(now, COUNT_TREND_DAY_COUNT)
    const monthStart = utcMonthStart(months[0]?.key ?? '1970-01')
    const dayStart = utcDayStart(recentDays[0]?.key ?? '1970-01-01')
    const createdAt = sfFormSubmissions.createdAt

    const [windows] = await db
      .select({
        current: sql<number>`count(*) filter (where ${createdAt} >= ${windowStart} and ${createdAt} <= ${now})::int`,
        prior: sql<number>`count(*) filter (where ${createdAt} >= ${priorStart} and ${createdAt} < ${windowStart})::int`,
      })
      .from(sfFormSubmissions)

    const monthRows = await db
      .select({
        key: sql<string>`to_char(${createdAt} AT TIME ZONE 'UTC', 'YYYY-MM')`,
        value: sql<number>`count(*)::int`,
      })
      .from(sfFormSubmissions)
      .where(sql`${createdAt} >= ${monthStart} and ${createdAt} <= ${now}`)
      .groupBy(sql`to_char(${createdAt} AT TIME ZONE 'UTC', 'YYYY-MM')`)

    const dayRows = await db
      .select({
        key: sql<string>`to_char(${createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
        value: sql<number>`count(*)::int`,
      })
      .from(sfFormSubmissions)
      .where(sql`${createdAt} >= ${dayStart} and ${createdAt} <= ${now}`)
      .groupBy(sql`to_char(${createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`)

    return {
      ok: true,
      data: assembleCountTrend({
        now,
        current: Number(windows?.current ?? 0),
        prior: Number(windows?.prior ?? 0),
        monthRows: monthRows.map((row) => ({
          key: String(row.key),
          value: Number(row.value) || 0,
        })),
        dayRows: dayRows.map((row) => ({
          key: String(row.key),
          value: Number(row.value) || 0,
        })),
      }),
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Forms trend dashboard query failed'
    console.error('[dashboard] forms.trend stats failed', error)
    return {
      ok: false,
      error: message,
      status: 'error',
    }
  }
}
