import React from 'react'
import { getTranslations } from 'next-intl/server'

import { coreAdminPath } from '@/core/admin-paths'
import { DashboardCountTrendBody } from '@/core/dashboard/charts/DashboardCountTrendBody'
import { countTrendSnapshotFromResult } from '@/core/dashboard/charts/count-trend'
import { DASH_SERIES } from '@/core/dashboard/charts/series'
import { DashboardSoftPlaceholder } from '@/core/dashboard/widgets/DashboardSoftPlaceholder'

import { loadEmailTrendStats } from './email-trend-stats'

/**
 * product:email-manager Dashboard card — sent-volume trend windows.
 */
export async function EmailTrendWidget() {
  const [result, t] = await Promise.all([
    loadEmailTrendStats(),
    getTranslations('product:email-manager'),
  ])
  const snapshot = countTrendSnapshotFromResult(result)
  const footerHref = coreAdminPath('/email')
  const footerLabel = t('openManager')

  if (!snapshot) {
    return (
      <DashboardSoftPlaceholder
        status={!result.ok && result.status === 'unavailable' ? 'unavailable' : 'soft-fail'}
        hint={t('volumeHint')}
        footerHref={footerHref}
        footerLabel={footerLabel}
      />
    )
  }

  return (
    <DashboardCountTrendBody
      ariaLabel={t('sentAriaLabel')}
      snapshot={snapshot}
      unitLabel="sends"
      areaLabel="Sends by month"
      footerHref={footerHref}
      footerLabel={footerLabel}
      areaColor={DASH_SERIES[0]}
    />
  )
}

export default EmailTrendWidget
