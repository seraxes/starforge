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
 * Email send trend for `email.trend` — successful sends only (`status = sent`).
 * Soft-fails when the send log is unreachable.
 */
export async function loadEmailTrendStats(
  now = new Date(),
): Promise<DashboardStatsResult<CountTrendSnapshot>> {
  try {
    const { sql } = await import('drizzle-orm')
    const { db } = await import('@/core/db')
    const { sfEmailSends } = await import('../schema')

    const windowStart = new Date(now.getTime() - COUNT_TREND_WINDOW_DAYS * DAY_MS)
    const priorStart = new Date(windowStart.getTime() - COUNT_TREND_WINDOW_DAYS * DAY_MS)
    const months = monthSeriesBuckets(now, COUNT_TREND_MONTH_COUNT)
    const recentDays = daySeriesBuckets(now, COUNT_TREND_DAY_COUNT)
    const monthStart = utcMonthStart(months[0]?.key ?? '1970-01')
    const dayStart = utcDayStart(recentDays[0]?.key ?? '1970-01-01')
    const createdAt = sfEmailSends.createdAt
    const sent = sql`${sfEmailSends.status} = 'sent'`

    const [windows] = await db
      .select({
        current: sql<number>`count(*) filter (where ${sent} and ${createdAt} >= ${windowStart} and ${createdAt} <= ${now})::int`,
        prior: sql<number>`count(*) filter (where ${sent} and ${createdAt} >= ${priorStart} and ${createdAt} < ${windowStart})::int`,
      })
      .from(sfEmailSends)

    const monthRows = await db
      .select({
        key: sql<string>`to_char(${createdAt} AT TIME ZONE 'UTC', 'YYYY-MM')`,
        value: sql<number>`count(*)::int`,
      })
      .from(sfEmailSends)
      .where(sql`${sent} and ${createdAt} >= ${monthStart} and ${createdAt} <= ${now}`)
      .groupBy(sql`to_char(${createdAt} AT TIME ZONE 'UTC', 'YYYY-MM')`)

    const dayRows = await db
      .select({
        key: sql<string>`to_char(${createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
        value: sql<number>`count(*)::int`,
      })
      .from(sfEmailSends)
      .where(sql`${sent} and ${createdAt} >= ${dayStart} and ${createdAt} <= ${now}`)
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
      error instanceof Error ? error.message : 'Email trend dashboard query failed'
    console.error('[dashboard] email.trend stats failed', error)
    return {
      ok: false,
      error: message,
      status: 'error',
    }
  }
}
