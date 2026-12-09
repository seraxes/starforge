import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  COUNT_TREND_DAY_COUNT,
  COUNT_TREND_MONTH_COUNT,
  COUNT_TREND_WINDOW_DAYS,
  assembleCountTrend,
  countTrendSnapshotFromResult,
} from './count-trend'

const NOW = new Date('2026-12-09T12:00:00.000Z')

describe('assembleCountTrend', () => {
  it('fills month and day buckets and keeps window totals', () => {
    const snapshot = assembleCountTrend({
      now: NOW,
      current: 12,
      prior: 8,
      monthRows: [
        { key: '2026-12', value: 5 },
        { key: '2026-11', value: 7 },
        { key: '1999-01', value: 99 },
      ],
      dayRows: [
        { key: '2026-12-09', value: 2 },
        { key: '2026-12-08', value: 1 },
      ],
    })

    assert.equal(snapshot.windowDays, COUNT_TREND_WINDOW_DAYS)
    assert.equal(snapshot.current, 12)
    assert.equal(snapshot.prior, 8)
    assert.equal(snapshot.months.length, COUNT_TREND_MONTH_COUNT)
    assert.equal(snapshot.recentDays.length, COUNT_TREND_DAY_COUNT)
    assert.equal(snapshot.months.at(-1)?.key, '2026-12')
    assert.equal(snapshot.months.at(-1)?.value, 5)
    assert.equal(snapshot.months.at(-2)?.value, 7)
    assert.equal(snapshot.recentDays.at(-1)?.key, '2026-12-09')
    assert.equal(snapshot.recentDays.at(-1)?.value, 2)
    assert.equal(snapshot.recentDays.at(-2)?.value, 1)
    assert.ok(snapshot.months.every((point) => point.value !== 99))
  })

  it('clamps non-finite and negative counts to zero', () => {
    const snapshot = assembleCountTrend({
      now: NOW,
      current: Number.NaN,
      prior: -4,
      monthRows: [{ key: '2026-12', value: -3 }],
      dayRows: [{ key: '2026-12-09', value: Number.POSITIVE_INFINITY }],
    })
    assert.equal(snapshot.current, 0)
    assert.equal(snapshot.prior, 0)
    assert.equal(snapshot.months.at(-1)?.value, 0)
    assert.equal(snapshot.recentDays.at(-1)?.value, 0)
  })
})

describe('countTrendSnapshotFromResult', () => {
  it('passes through an ok snapshot', () => {
    const data = assembleCountTrend({
      now: NOW,
      current: 1,
      prior: 0,
      monthRows: [],
      dayRows: [],
    })
    assert.equal(countTrendSnapshotFromResult({ ok: true, data }), data)
  })

  it('returns null on soft-fail / unavailable (does not invent zeros)', () => {
    assert.equal(
      countTrendSnapshotFromResult({
        ok: false,
        error: 'db down',
        status: 'error',
      }),
      null,
    )
    assert.equal(
      countTrendSnapshotFromResult({
        ok: false,
        error: 'module off',
        status: 'unavailable',
      }),
      null,
    )
  })
})
