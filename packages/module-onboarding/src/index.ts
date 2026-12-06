/**
 * @starforge/module-onboarding — optional Onboarding pack.
 * Schema stays in the host (`src/modules/onboarding/schema.ts`). Forms,
 * Media, Email Manager, and Profiles stay behind their public doors.
 * Documents and Fleet are optional edges via their api.server doors.
 * Message packs stay under `src/modules/onboarding/messages` for codegen.
 * The driver-home particle ships in this package (not a second package).
 */

export { ONBOARDING_MODULE_ID } from './ids'
export { runOnboardingDoor } from './door'
export type { OnboardingDoorResult } from './door'
export { DEFAULT_ONBOARDING_MODULE_SETTINGS } from './types'
export type {
  OnboardingDocumentSlotRecord,
  OnboardingEventRecord,
  OnboardingEventTypeRecord,
  OnboardingIdentityFacts,
  OnboardingMailLogRecord,
  OnboardingModuleSettings,
  OnboardingQualificationRecord,
  OnboardingStationRecord,
  OnboardingStatusRecord,
  OnboardingTagRecord,
  OnboardingTrainingReportRecord,
  OnboardingWorkerRow,
} from './types'
