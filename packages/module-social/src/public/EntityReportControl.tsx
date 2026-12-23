import React from 'react'
import { getTranslations } from 'next-intl/server'

import { findOpenGroupReport, findOpenPageReport } from '../reports-store'
import { loadSocialModuleSettings } from '../settings'
import { EntityReportForm } from './EntityReportForm'

/** Signed-in non-owner Report control for a group or page the viewer can open. */
export async function EntityReportControl({
  kind,
  targetId,
  ownerUserId,
  viewerUserId,
}: {
  kind: 'group' | 'page'
  targetId: string
  ownerUserId: string
  viewerUserId: string
}) {
  if (!viewerUserId || viewerUserId === ownerUserId) return null

  const [t, pack, openReport] = await Promise.all([
    getTranslations('product:social'),
    loadSocialModuleSettings(),
    kind === 'group'
      ? findOpenGroupReport(viewerUserId, targetId)
      : findOpenPageReport(viewerUserId, targetId),
  ])
  const enabled = pack.settings.enabledReportReasons
  const reasons = [
    enabled.includes('spam') ? { reason: 'spam', label: t('storyReportSpam') } : null,
    enabled.includes('harassment')
      ? { reason: 'harassment', label: t('storyReportHarassment') }
      : null,
  ].filter((row): row is { reason: string; label: string } => row != null)
  if (reasons.length === 0) return null

  return (
    <details className="sf-social-follow-action">
      <summary className="sf-social-follow-btn">
        {openReport
          ? t('storyReportSent')
          : kind === 'group'
            ? t('groupReport')
            : t('pageReport')}
      </summary>
      <EntityReportForm kind={kind} targetId={targetId} reasons={reasons} />
    </details>
  )
}
