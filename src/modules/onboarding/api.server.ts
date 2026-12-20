/**
 * Host shim — server door lives in `@seraxes/module-onboarding`.
 *
 *   import {
 *     listOnboardingStatuses,
 *     getOnboardingIdentityFacts,
 *     inviteOnboardingPersonDoor,
 *   } from '@/modules/onboarding/api.server'
 *
 * Other packs must call this path only — not the package store or schema.
 *
 * Account doors: exportOwnOnboardingRecord / hideOwnedOnboardingContent /
 * purgeOwnOnboardingRecord on `onboarding-api-server` (`loadModuleDoor`).
 */

import 'server-only'

export {
  ONBOARDING_MODULE_ID,
  runOnboardingDoor,
  ONBOARDING_ACCOUNT_TABLE_NAMES,
  ONBOARDING_ACCOUNT_REGISTRY,
  listRegisteredOnboardingAccountTables,
  listSfOnboardingTablesFromSchemaSource,
  exportOwnOnboardingRecordPure,
  hideOwnedOnboardingContentPure,
  purgeOwnOnboardingRecordPure,
  exportOwnOnboardingRecordFromDb,
  hideOwnedOnboardingContentInDb,
  purgeOwnOnboardingRecordFromDb,
  exportOwnOnboardingRecord,
  hideOwnedOnboardingContent,
  purgeOwnOnboardingRecord,
  listOnboardingStatuses,
  getOnboardingIdentityFacts,
  writeOnboardingIdentityFacts,
  isOnboardingUserBookable,
  listOnboardingStations,
  listOnboardingWorkers,
  listOnboardingEventsForUser,
  getOnboardingPersonCard,
  inviteOnboardingPersonDoor,
  setOnboardingEventOutcomeDoor,
  createOnboardingEventDoor,
  listOnboardingMailLogsForUser,
  recordOnboardingMailLogDoor,
  ensureOnboardingEmailStartersDoor,
  seedOnboardingEmailStartersDoor,
  getOnboardingLatestTrainingResult,
  listOnboardingTrainingReports,
  listOnboardingQualifications,
  saveOnboardingTrainingReportDoor,
  recordOnboardingQuizAttemptDoor,
  listOnboardingDocumentSlots,
  saveOnboardingValidUntilDoor,
  loadOnboardingSettingsDoor,
  saveOnboardingSettingsDoor,
  getHomeSummary,
  planOnboardingHomeSummary,
} from '@seraxes/module-onboarding/api.server'
export type {
  OnboardingDoorResult,
  OnboardingDocumentSlotRecord,
  OnboardingEventRecord,
  OnboardingIdentityFacts,
  OnboardingMailLogRecord,
  OnboardingModuleSettings,
  OnboardingQualificationRecord,
  OnboardingStationRecord,
  OnboardingStatusRecord,
  OnboardingTrainingReportRecord,
  OnboardingWorkerRow,
  InviteResult,
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  AccountDoorRefuseReason,
  OnboardingAccountTableName,
} from '@seraxes/module-onboarding/api.server'
