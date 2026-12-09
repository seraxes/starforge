import React from 'react'

import { coreAdminPath } from '@/core/admin-paths'
import { DashboardCountTrendBody } from '@/core/dashboard/charts/DashboardCountTrendBody'
import { countTrendSnapshotFromResult } from '@/core/dashboard/charts/count-trend'
import { DASH_SERIES } from '@/core/dashboard/charts/series'
import { DashboardSoftPlaceholder } from '@/core/dashboard/widgets/DashboardSoftPlaceholder'

import { loadMediaTrendStats } from './media-trend-stats'

/**
 * product:media Dashboard card — upload trend (30d vs prior + monthly area).
 */
export async function MediaTrendWidget() {
  const result = await loadMediaTrendStats()
  const snapshot = countTrendSnapshotFromResult(result)
  const footerHref = coreAdminPath('/media')
  const footerLabel = 'Open Media library'

  if (!snapshot) {
    return (
      <DashboardSoftPlaceholder
        status={!result.ok && result.status === 'unavailable' ? 'unavailable' : 'soft-fail'}
        hint="Upload trend windows will appear here when the media library is reachable."
        footerHref={footerHref}
        footerLabel={footerLabel}
      />
    )
  }

  return (
    <DashboardCountTrendBody
      ariaLabel="Media upload trend"
      snapshot={snapshot}
      unitLabel="uploads"
      areaLabel="Uploads by month"
      footerHref={footerHref}
      footerLabel={footerLabel}
      areaColor={DASH_SERIES[2]}
    />
  )
}

export default MediaTrendWidget
