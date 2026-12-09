import React from 'react'

import { coreAdminPath } from '@/core/admin-paths'
import { DashboardCountTrendBody } from '@/core/dashboard/charts/DashboardCountTrendBody'
import { DASH_SERIES } from '@/core/dashboard/charts/series'
import { countTrendSnapshotFromResult } from '@/core/dashboard/charts/count-trend'
import { DashboardSoftPlaceholder } from '@/core/dashboard/widgets/DashboardSoftPlaceholder'

import { loadFormsTrendStats } from './forms-trend-stats'

/**
 * product:forms Dashboard card — submissions trend (30d vs prior + monthly area).
 */
export async function FormsTrendWidget() {
  const result = await loadFormsTrendStats()
  const snapshot = countTrendSnapshotFromResult(result)
  const footerHref = coreAdminPath('/forms/submissions')
  const footerLabel = 'Open Form submissions'

  if (!snapshot) {
    return (
      <DashboardSoftPlaceholder
        status={!result.ok && result.status === 'unavailable' ? 'unavailable' : 'soft-fail'}
        hint="Submission trend windows will appear here when the forms store is reachable."
        footerHref={footerHref}
        footerLabel={footerLabel}
      />
    )
  }

  return (
    <DashboardCountTrendBody
      ariaLabel="Forms submissions trend"
      snapshot={snapshot}
      unitLabel="submissions"
      areaLabel="Submissions by month"
      footerHref={footerHref}
      footerLabel={footerLabel}
      areaColor={DASH_SERIES[1]}
    />
  )
}

export default FormsTrendWidget
