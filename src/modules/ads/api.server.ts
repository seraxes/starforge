/**
 * Host shim — server door lives in `@starforge/module-ads`.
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
} from '@starforge/module-ads/api.server'
export type {
  AdsCampaignRecord,
  AdsCreditBalanceRecord,
  AdsPackageRecord,
  AdsPlacementRecord,
  CampaignStatus,
} from '@starforge/module-ads/api.server'
