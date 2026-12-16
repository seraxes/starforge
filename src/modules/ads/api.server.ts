/**
 * Host shim — server door lives in `@seraxes/module-ads`.
 *
 *   import { listPackages, findPackageById } from '@/modules/ads/api.server'
 */

import 'server-only'

export {
  ADS_MODULE_ID,
  CAMPAIGN_STATUSES,
  isCampaignStatus,
  findCampaignById,
  findCreditBalanceByBuyer,
  findPackageById,
  findPlacementById,
  listCampaigns,
  listPackages,
  listPlacements,
  ADS_PAYMENT_HOOK,
  ensureAdsPaymentHook,
  ensureAdsPaymentHookReady,
  startAdsPackageCheckout,
} from '@seraxes/module-ads/api.server'
export type {
  AdsCampaignRecord,
  AdsCreditBalanceRecord,
  AdsPackageRecord,
  AdsPlacementRecord,
  CampaignStatus,
} from '@seraxes/module-ads/api.server'
