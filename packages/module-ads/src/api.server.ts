/**
 * product:ads server door.
 *
 *   import { listPackages, findPackageById } from '@/modules/ads/api.server'
 *
 * Account doors: exportOwnAdsRecord / hideOwnedAdsContent /
 * purgeOwnAdsRecord on `ads-api-server` (`loadModuleDoor`).
 */

import 'server-only'

import {
  exportOwnAdsRecordFromDb,
  hideOwnedAdsContentInDb,
  purgeOwnAdsRecordFromDb,
} from './account-store'
import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
} from './account'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

export { ADS_MODULE_ID } from './ids'
export type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  AccountDoorRefuseReason,
  AdsAccountTableName,
} from './account'
export {
  ADS_ACCOUNT_TABLE_NAMES,
  ADS_ACCOUNT_REGISTRY,
  listRegisteredAdsAccountTables,
  listSfAdsTablesFromSchemaSource,
  exportOwnAdsRecord as exportOwnAdsRecordPure,
  hideOwnedAdsContent as hideOwnedAdsContentPure,
  purgeOwnAdsRecord as purgeOwnAdsRecordPure,
} from './account'
export {
  exportOwnAdsRecordFromDb,
  hideOwnedAdsContentInDb,
  purgeOwnAdsRecordFromDb,
} from './account-store'

export {
  CAMPAIGN_STATUSES,
  isCampaignStatus,
} from './types'
export type {
  AdsCampaignRecord,
  AdsCreditBalanceRecord,
  AdsPackageRecord,
  AdsPlacementRecord,
  CampaignStatus,
} from './types'

export {
  findCampaignById,
  findCreditBalanceByBuyer,
  findPackageById,
  findPlacementById,
  listCampaigns,
  listPackages,
  listPlacements,
} from './store'
export {
  ADS_PAYMENT_HOOK,
  ensureAdsPaymentHook,
  ensureAdsPaymentHookReady,
  startAdsPackageCheckout,
} from './payment-bridge'
export type { StartAdsCheckoutInput, StartAdsCheckoutResult } from './payment-bridge'

async function adsEnabled(): Promise<boolean> {
  const settings = await getSiteSettings()
  return isCatalogModuleEnabled(settings, MODULE_IDS.ads)
}

/**
 * Account download block for this member’s Ads rows.
 * Through `loadModuleDoor('ads-api-server')`. Null when Ads is off or id empty.
 */
export async function exportOwnAdsRecord(
  userId: string,
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  if (!(await adsEnabled())) return null
  return exportOwnAdsRecordFromDb(id)
}

/**
 * Hide this member’s Ads content. Keeps rows; never purges.
 * Through `loadModuleDoor('ads-api-server')`. Staff accounts refused.
 */
export async function hideOwnedAdsContent(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  if (!(await adsEnabled())) return { ok: false, reason: 'disabled' }
  return hideOwnedAdsContentInDb(input)
}

/**
 * Purge this member’s Ads rows. Core retention final-delete only.
 * Through `loadModuleDoor('ads-api-server')`. Not called by hide.
 */
export async function purgeOwnAdsRecord(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  if (!(await adsEnabled())) return { ok: false, reason: 'disabled' }
  return purgeOwnAdsRecordFromDb(input)
}
