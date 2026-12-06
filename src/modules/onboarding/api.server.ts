/**
 * Host shim — server door lives in `@starforge/module-onboarding`.
 *
 *   import {
 *     listOnboardingStatuses,
 *     getOnboardingIdentityFacts,
 *     inviteOnboardingPersonDoor,
 *   } from '@/modules/onboarding/api.server'
 *
 * Other packs must call this path only — not the package store or schema.
 */

import 'server-only'

export {
  ONBOARDING_MODULE_ID,
  runOnboardingDoor,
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
} from '@starforge/module-onboarding/api.server'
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
} from '@starforge/module-onboarding/api.server'
