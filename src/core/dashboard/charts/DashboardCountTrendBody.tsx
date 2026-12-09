import React from 'react'

import { DashboardCardFooter } from '../DashboardCardFooter'
import { DashboardAreaChart, DashboardSparkline } from './DashboardCharts'
import {
  DASH_SERIES,
  formatCount,
  formatSignedPercent,
  percentDelta,
} from './series'
import type { CountTrendSnapshot } from './count-trend'

function Delta(props: { pct: number | null; hint: string }) {
  if (props.pct == null) return null
  const tone = props.pct > 0 ? 'up' : props.pct < 0 ? 'down' : 'flat'
  return (
    <p className={`sf-dash-kpi-delta sf-dash-kpi-delta-${tone}`}>
      {formatSignedPercent(props.pct)} {props.hint}
    </p>
  )
}

export type DashboardCountTrendBodyProps = {
  ariaLabel: string
  snapshot: CountTrendSnapshot
  /** Short noun for the KPI (“submissions”, “sends”, “uploads”). */
  unitLabel: string
  areaLabel: string
  footerHref: string
  footerLabel: string
  areaColor?: string
}

/** Shared count-trend card body — KPI tiles + monthly area chart. */
export function DashboardCountTrendBody(props: DashboardCountTrendBodyProps) {
  const {
    ariaLabel,
    snapshot,
    unitLabel,
    areaLabel,
    footerHref,
    footerLabel,
    areaColor = DASH_SERIES[0],
  } = props
  const hint = `vs prior ${snapshot.windowDays} days`
  const thisMonth = snapshot.months.at(-1)?.value ?? 0
  const prevMonth = snapshot.months.at(-2)?.value ?? 0

  return (
    <div className="sf-dashboard-count-trend" aria-label={ariaLabel}>
      <dl className="sf-dash-kpis">
        <div className="sf-dash-kpi" data-tone="blue">
          <dt>Last {snapshot.windowDays} days</dt>
          <dd>{formatCount(snapshot.current)}</dd>
          <div className="sf-dash-kpi-chart">
            <DashboardSparkline
              values={snapshot.recentDays.map((point) => point.value)}
              title={`${unitLabel} over the last ${snapshot.recentDays.length} days`}
            />
          </div>
          <Delta pct={percentDelta(snapshot.current, snapshot.prior)} hint={hint} />
        </div>
        <div className="sf-dash-kpi" data-tone="teal">
          <dt>This month</dt>
          <dd>{formatCount(thisMonth)}</dd>
          <div className="sf-dash-kpi-chart">
            <DashboardSparkline
              values={snapshot.months.map((point) => point.value)}
              title={`${unitLabel} by month`}
            />
          </div>
          <Delta pct={percentDelta(thisMonth, prevMonth)} hint="vs last month" />
        </div>
        <div className="sf-dash-kpi" data-tone="orange">
          <dt>Prior {snapshot.windowDays} days</dt>
          <dd>{formatCount(snapshot.prior)}</dd>
          <div className="sf-dash-kpi-chart sf-dash-kpi-status">
            <span className="sf-dash-status-orb" aria-hidden="true" />
          </div>
          <p className="sf-dash-kpi-delta">{unitLabel}</p>
        </div>
      </dl>

      <section className="sf-dash-chart" aria-label={areaLabel}>
        <header className="sf-dash-chart-head">
          <div>
            <h3>{areaLabel}</h3>
            <p className="sf-dash-chart-sub">Last {snapshot.months.length} months</p>
          </div>
        </header>
        <DashboardAreaChart
          points={snapshot.months}
          color={areaColor}
          label={areaLabel}
        />
      </section>

      <DashboardCardFooter href={footerHref} label={footerLabel} />
    </div>
  )
}
