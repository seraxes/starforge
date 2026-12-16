/**
 * Ads campaign mail starters. Idempotent ensure. Edit copy under Email Manager.
 */

import 'server-only'

import { ADS_CAMPAIGN_LIVE_TRIGGER, ADS_CAMPAIGN_OFFLINE_TRIGGER } from './triggers'

const STARTERS = [
  {
    tplId: 'tpl-ads-campaign-live-default',
    ruleId: 'rule-ads-campaign-live-default',
    tplLabel: 'Ads — campaign live',
    ruleLabel: 'Ads — campaign live',
    triggerKey: ADS_CAMPAIGN_LIVE_TRIGGER,
    subject: 'Your ad is live: {{title}}',
    bodyText: 'Hi,\n\nYour campaign “{{title}}” ({{packageTitle}}) is live.\n\n— Starforge Ads',
  },
  {
    tplId: 'tpl-ads-campaign-offline-default',
    ruleId: 'rule-ads-campaign-offline-default',
    tplLabel: 'Ads — campaign offline',
    ruleLabel: 'Ads — campaign offline',
    triggerKey: ADS_CAMPAIGN_OFFLINE_TRIGGER,
    subject: 'Your ad is offline: {{title}}',
    bodyText:
      'Hi,\n\nYour campaign “{{title}}” ({{packageTitle}}) is offline after a refund.\n\n— Starforge Ads',
  },
] as const

export async function ensureAdsEmailStartersSeeded(): Promise<void> {
  try {
    const { seedEmailStarter } = await import('@/modules/email-manager/api.server')
    for (const starter of STARTERS) {
      await seedEmailStarter({
        template: {
          id: starter.tplId,
          label: starter.tplLabel,
          moduleCategory: 'other',
          subject: starter.subject,
          bodyText: starter.bodyText,
        },
        rule: {
          id: starter.ruleId,
          label: starter.ruleLabel,
          moduleCategory: 'other',
          enabled: true,
          triggerKey: starter.triggerKey,
          mode: 'automatic',
          conditions: { all: [] },
          audience: { toFromPayload: ['buyerEmail'] },
          templateId: starter.tplId,
        },
        mode: 'ensure',
      })
    }
  } catch (error) {
    console.error('[ads] email starter seed failed', error)
  }
}
