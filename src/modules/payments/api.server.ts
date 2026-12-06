/**
 * Host shim — account door lives in `@starforge/module-payments`.
 *
 * Callers and Core retention use `@/modules/payments/api.server` only.
 * Do not import the package store or schema.
 */

import 'server-only'

export {
  PAYMENTS_ACCOUNT_TABLE_NAMES,
  PAYMENTS_ACCOUNT_REGISTRY,
  listRegisteredPaymentsAccountTables,
  listSfPayTablesFromSchemaSource,
  exportOwnPaymentsRecordPure,
  hideOwnedPaymentsContentPure,
  purgeOwnPaymentsRecordPure,
  exportOwnPaymentsRecordFromDb,
  hideOwnedPaymentsContentInDb,
  purgeOwnPaymentsRecordFromDb,
  exportOwnPaymentsRecord,
  hideOwnedPaymentsContent,
  purgeOwnPaymentsRecord,
} from '@starforge/module-payments/api.server'
export type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  AccountDoorRefuseReason,
  PaymentsAccountTableName,
} from '@starforge/module-payments/api.server'
