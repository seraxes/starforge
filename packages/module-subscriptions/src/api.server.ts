/**
 * product:subscriptions server door (package) — account export / hide / purge.
 *
 * Host callers use `@/modules/subscriptions/api.server`. Plan resolve and
 * checkout stay on `@/modules/subscriptions/api`. Core retention loads this
 * door via `loadModuleDoor('subscriptions-api-server')`.
 */

import 'server-only'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import {
  exportOwnSubscriptionsRecordFromDb,
  hideOwnedSubscriptionsContentInDb,
  purgeOwnSubscriptionsRecordFromDb,
} from './account-store'
import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
} from './account'

export type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  AccountDoorRefuseReason,
  SubscriptionsAccountTableName,
} from './account'
export {
  SUBSCRIPTIONS_ACCOUNT_TABLE_NAMES,
  SUBSCRIPTIONS_ACCOUNT_REGISTRY,
  listRegisteredSubscriptionsAccountTables,
  listSfSubTablesFromSchemaSource,
  exportOwnSubscriptionsRecord as exportOwnSubscriptionsRecordPure,
  hideOwnedSubscriptionsContent as hideOwnedSubscriptionsContentPure,
  purgeOwnSubscriptionsRecord as purgeOwnSubscriptionsRecordPure,
} from './account'
export {
  exportOwnSubscriptionsRecordFromDb,
  hideOwnedSubscriptionsContentInDb,
  purgeOwnSubscriptionsRecordFromDb,
} from './account-store'

async function subscriptionsEnabled(): Promise<boolean> {
  try {
    const settings = await getSiteSettings()
    return isCatalogModuleEnabled(settings, MODULE_IDS.subscriptions)
  } catch {
    return false
  }
}

/**
 * Account download block for this member’s Subscriptions rows.
 * Through `loadModuleDoor('subscriptions-api-server')`. Null when Subscriptions is off or id empty.
 */
export async function exportOwnSubscriptionsRecord(
  userId: string,
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  if (!(await subscriptionsEnabled())) return null
  return exportOwnSubscriptionsRecordFromDb(id)
}

/**
 * Hide this member’s Subscriptions content. Keeps rows; never purges.
 * Through `loadModuleDoor('subscriptions-api-server')`. Staff accounts refused.
 */
export async function hideOwnedSubscriptionsContent(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  if (!(await subscriptionsEnabled())) return { ok: false, reason: 'disabled' }
  return hideOwnedSubscriptionsContentInDb(input)
}

/**
 * Purge this member’s Subscriptions rows. Core retention final-delete only.
 * Through `loadModuleDoor('subscriptions-api-server')`. Not called by hide.
 */
export async function purgeOwnSubscriptionsRecord(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  if (!(await subscriptionsEnabled())) return { ok: false, reason: 'disabled' }
  return purgeOwnSubscriptionsRecordFromDb(input)
}
