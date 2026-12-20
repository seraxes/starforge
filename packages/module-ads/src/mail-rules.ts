/**
 * Ads campaign mail decisions. Pure. Email Manager owns the send.
 * A skipped or failed emit never changes campaign status.
 */

import type { AdsCampaignPhase } from './fulfillment'
import {
  ADS_CAMPAIGN_LIVE_TRIGGER,
  ADS_CAMPAIGN_OFFLINE_TRIGGER,
} from './triggers'

export type AdsCampaignMailKind = 'live' | 'offline'

export type AdsCampaignMailPlan =
  | {
      emit: true
      triggerKey:
        | typeof ADS_CAMPAIGN_LIVE_TRIGGER
        | typeof ADS_CAMPAIGN_OFFLINE_TRIGGER
      campaignStatus: AdsCampaignPhase
    }
  | {
      emit: false
      triggerKey: null
      campaignStatus: AdsCampaignPhase
    }

export function planAdsCampaignMail(input: {
  kind: AdsCampaignMailKind
  emailManagerEnabled: boolean
  campaignStatus: AdsCampaignPhase
}): AdsCampaignMailPlan {
  if (!input.emailManagerEnabled) {
    return {
      emit: false,
      triggerKey: null,
      campaignStatus: input.campaignStatus,
    }
  }
  return {
    emit: true,
    triggerKey:
      input.kind === 'live'
        ? ADS_CAMPAIGN_LIVE_TRIGGER
        : ADS_CAMPAIGN_OFFLINE_TRIGGER,
    campaignStatus: input.campaignStatus,
  }
}
