/**
 * product:marketplace server door.
 *
 * Host callers use `@/modules/marketplace/api.server`.
 *
 *   import { MARKETPLACE_MODULE_ID, runMarketplaceDoor } from '@/modules/marketplace/api.server'
 *
 * When Marketplace is off, `runMarketplaceDoor` returns immediately (`reason: 'disabled'`).
 * Public browse / create / detail use this door; writes also gate through it in actions.
 */

import 'server-only'

import {
  exportOwnMarketplaceRecordFromDb,
  hideOwnedMarketplaceContentInDb,
  purgeOwnMarketplaceRecordFromDb,
} from './account-store'
import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
} from './account'

export { MARKETPLACE_MODULE_ID } from './ids'
export { runMarketplaceDoor } from './door'
export type { MarketplaceDoorResult } from './door'
export {
  MARKETPLACE_LISTING_FEE_HOOK,
  ensureMarketplacePaymentHook,
  ensureMarketplacePaymentHookReady,
  startListingFeeCheckout,
} from './payment-bridge'
export type {
  StartListingFeeCheckoutInput,
  StartListingFeeCheckoutResult,
} from './payment-bridge'
export type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
} from './account'
export {
  exportOwnMarketplaceRecordFromDb,
  hideOwnedMarketplaceContentInDb,
  purgeOwnMarketplaceRecordFromDb,
} from './account-store'

export async function exportOwnMarketplaceRecord(
  userId: string,
): Promise<AccountExportPayload | null> {
  return exportOwnMarketplaceRecordFromDb(userId)
}

export async function hideOwnedMarketplaceContent(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  return hideOwnedMarketplaceContentInDb(input)
}

export async function purgeOwnMarketplaceRecord(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  return purgeOwnMarketplaceRecordFromDb(input)
}
