/**
 * Host shim — server door lives in `@starforge/module-marketplace`.
 *
 *   import { MARKETPLACE_MODULE_ID, runMarketplaceDoor } from '@/modules/marketplace/api.server'
 */

import 'server-only'

export {
  MARKETPLACE_MODULE_ID,
  runMarketplaceDoor,
  MARKETPLACE_LISTING_FEE_HOOK,
  ensureMarketplacePaymentHook,
  ensureMarketplacePaymentHookReady,
  startListingFeeCheckout,
  exportOwnMarketplaceRecordFromDb,
  hideOwnedMarketplaceContentInDb,
  purgeOwnMarketplaceRecordFromDb,
  exportOwnMarketplaceRecord,
  hideOwnedMarketplaceContent,
  purgeOwnMarketplaceRecord,
} from '@starforge/module-marketplace/api.server'
export type {
  MarketplaceDoorResult,
  StartListingFeeCheckoutInput,
  StartListingFeeCheckoutResult,
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
} from '@starforge/module-marketplace/api.server'
