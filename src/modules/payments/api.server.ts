/**
 * product:payments server door — account export / hide / purge.
 *
 *   import {
 *     exportOwnPaymentsRecord,
 *     hideOwnedPaymentsContent,
 *     purgeOwnPaymentsRecord,
 *   } from '@/modules/payments/api.server'
 *
 * Commerce cart/checkout stays on `@/modules/payments/api`.
 * Core retention loads this door via `loadModuleDoor('payments-api-server')`.
 */

import 'server-only'

import {
  exportOwnPaymentsRecordFromDb,
  hideOwnedPaymentsContentInDb,
  purgeOwnPaymentsRecordFromDb,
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
  PaymentsAccountTableName,
} from './account'
export {
  PAYMENTS_ACCOUNT_TABLE_NAMES,
  PAYMENTS_ACCOUNT_REGISTRY,
  listRegisteredPaymentsAccountTables,
  listSfPayTablesFromSchemaSource,
  exportOwnPaymentsRecord as exportOwnPaymentsRecordPure,
  hideOwnedPaymentsContent as hideOwnedPaymentsContentPure,
  purgeOwnPaymentsRecord as purgeOwnPaymentsRecordPure,
} from './account'
export {
  exportOwnPaymentsRecordFromDb,
  hideOwnedPaymentsContentInDb,
  purgeOwnPaymentsRecordFromDb,
} from './account-store'

/** Through `loadModuleDoor('payments-api-server')`. */
export async function exportOwnPaymentsRecord(
  userId: string,
): Promise<AccountExportPayload | null> {
  return exportOwnPaymentsRecordFromDb(userId)
}

/**
 * Through `loadModuleDoor('payments-api-server')`. Staff accounts refused.
 * Keeps every Payments row. Never calls purge.
 */
export async function hideOwnedPaymentsContent(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  return hideOwnedPaymentsContentInDb(input)
}

/**
 * Through `loadModuleDoor('payments-api-server')`.
 * Core retention final-delete only — not the member hide path.
 */
export async function purgeOwnPaymentsRecord(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  return purgeOwnPaymentsRecordFromDb(input)
}
