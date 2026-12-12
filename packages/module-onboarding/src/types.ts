/** product:onboarding domain records (dashboard tiles + event-type catalog + staff tags + earlier). */

import type { OnboardingMailChannel, OnboardingMeetingMode } from './procedure-rules'
import type { OnboardingFormEditorAudience } from './status-form-edit-rules'
import type { OnboardingStatusPhase } from './status-rules'
import type {
  TrainerSlotKind,
  TrainerSlotStatus,
  TrainingChecklistSection,
  TrainingPassedValue,
  TrainingQualificationSource,
  TrainingReportStatus,
} from './training-rules'
import type { OnboardingDocumentKind } from './valid-until-rules'

export type OnboardingStatusRecord = {
  id: string
  key: string
  name: string
  phase: OnboardingStatusPhase
  /** Label shown on the driver / people list. */
  displayLabel: string
  actionChip: string
  nextStepMessage: string
  /**
   * Optional Pages page id for a longer explanation above the driver-home particle.
   * Pages owns the article. Empty = unbound.
   */
  pageId: string
  /** True when phase is active (or legacy flag). */
  bookable: boolean
  /** Forms definition id, or empty when the status has no intake. */
  formDefinitionId: string
  /**
   * Who may edit that Forms submission: driver, manager, or both.
   * Default both. Answers stay in Forms.
   */
  whoMayEdit: OnboardingFormEditorAudience
  /** Forms field names that count as required icons. Answers stay in Forms. */
  requiredFieldKeys: string[]
  /** Step colour (hex or named, like a staff tag). Empty allowed. */
  stepColor: string
  /**
   * When true, moving onto this status waits until every listed icon is approved.
   * Default false.
   */
  waitsForRequiredIcons: boolean
  /**
   * Email Manager reminder template id. Recruiting only; empty = unbound.
   * Subject/body stay in Email Manager.
   */
  reminderTemplateId: string
  sortOrder: number
  createdAt: Date
  updatedAt: Date
}

/** Approval mark for one required field — no copied Forms value. */
export type OnboardingRequiredApprovalRecord = {
  id: string
  userId: string
  fieldKey: string
  approvedByUserId: string
  approvedAt: Date
}

/** Unlock edge: entering from opens to as a parallel step. */
export type OnboardingStatusUnlockRecord = {
  id: string
  fromStatusId: string
  toStatusId: string
  createdAt: Date
}

/** One open workflow step for a person (main step stays on identity facts). */
export type OnboardingOpenStepRecord = {
  id: string
  userId: string
  statusId: string
  createdAt: Date
}

/**
 * Driver-home dashboard tile.
 * Empty statusIds = every person who has a status. Unpublished and staff-only are filtered in the particle.
 */
export type OnboardingDashboardTileRecord = {
  id: string
  title: string
  icon: string
  url: string
  sortOrder: number
  published: boolean
  statusIds: string[]
  staffOnly: boolean
  createdAt: Date
  updatedAt: Date
}

/** Module settings document in `sf_module_settings` (id = product:onboarding). */
export type OnboardingModuleSettings = {
  /** New-driver invite Email Manager template id. Empty = unbound. */
  inviteTemplateId: string
  /**
   * Public apply: Forms field name that holds email.
   * Empty → field named `email`.
   */
  emailFieldKey: string
  /**
   * Public apply: Forms field name that holds name.
   * Empty → field named `name`.
   */
  nameFieldKey: string
  /**
   * Public apply: Forms field name projected onto identity phone.
   * Empty → skip phone projection (invite phone stays blank).
   */
  phoneFieldKey: string
  /**
   * Public apply: Forms field name projected onto identity driver code.
   * Empty → skip. Present value must be 4–6 digits.
   */
  driverCodeFieldKey: string
  /**
   * Public apply: Forms field name projected onto identity station id.
   * Empty → skip.
   */
  stationFieldKey: string
}

export const DEFAULT_ONBOARDING_MODULE_SETTINGS: OnboardingModuleSettings = {
  inviteTemplateId: '',
  emailFieldKey: '',
  nameFieldKey: '',
  phoneFieldKey: '',
  driverCodeFieldKey: '',
  stationFieldKey: '',
}

/**
 * Event-type catalog row. Person cards store `key`.
 * Template id and Forms / status lists live here. Subject and body stay in Email Manager.
 */
export type OnboardingEventTypeRecord = {
  id: string
  key: string
  label: string
  enabled: boolean
  templateId: string
  formDefinitionId: string
  dateFieldNames: string[]
  activeStatusIds: string[]
  completedStatusIds: string[]
  sortOrder: number
  createdAt: Date
  updatedAt: Date
}

/** Depot row — catalog while Fleet is absent. */
export type OnboardingDepotRecord = {
  id: string
  name: string
  address: string
  sortOrder: number
  createdAt: Date
  updatedAt: Date
}

/**
 * Staff tag catalog row. Marks a person; does not move status.
 * Follow-up.tags stores these ids (not free-text labels).
 */
export type OnboardingTagRecord = {
  id: string
  label: string
  color: string
  todo: boolean
  fade: boolean
  sortOrder: number
  createdAt: Date
  updatedAt: Date
}

export type OnboardingIdentityFacts = {
  userId: string
  statusId: string
  /** Blank when unset. */
  driverCode: string
  /**
   * Resolved phone for display: onboarding fact when present,
   * otherwise Profiles fallback (never copies name/email).
   */
  phone: string
  /** Raw onboarding phone fact (empty when missing). */
  phoneFact: string
  stationId: string
  homeRunAllow: boolean
  homeRunFreeKm: number
  trainer: boolean
  clearquote: string
  createdAt: Date | null
  updatedAt: Date | null
}

/** Station picker row (`id` + display `label`). Fleet or depot catalog. */
export type OnboardingStationRecord = {
  id: string
  label: string
}

export type OnboardingEventRecord = {
  id: string
  userId: string
  /** Catalog key. Kept even when that type is later deactivated. */
  kind: string
  location: string
  address: string
  eventDate: string
  eventTime: string
  /** Internal instructor Core user id when set; empty → external courier fields. */
  instructorUserId: string
  courierName: string
  courierPhone: string
  meetingMode: OnboardingMeetingMode
  examUrl: string
  applicantResponse: string
  outcome: string
  outcomeActorUserId: string
  outcomeAt: Date | null
  alsoTrial: boolean
  requestedDates: string[]
  requestedSubmissionId: string
  dueNotice: boolean
  createdAt: Date
  updatedAt: Date
}

export type OnboardingNoteRecord = {
  id: string
  userId: string
  body: string
  authorUserId: string
  createdAt: Date
}

export type OnboardingFollowUpRecord = {
  id: string
  userId: string
  /** Catalog tag ids from sf_onboarding_tags. */
  tags: string[]
  note: string
  reminderStatus: string
  reminderSentAt: Date | null
  createdAt: Date
  updatedAt: Date
}

export type OnboardingCallRecord = {
  id: string
  userId: string
  callAt: Date | null
  done: boolean
  dueNotice: boolean
  createdAt: Date
  updatedAt: Date
}

export type OnboardingMailLogRecord = {
  id: string
  userId: string
  channel: OnboardingMailChannel
  subject: string
  body: string
  toEmail: string
  sentAt: Date
  senderUserId: string
  createdAt: Date
}

/** One event on the workers table event-stack column. */
export type OnboardingWorkerEventStackItem = {
  kind: string
  eventDate: string
}

/** Workers table row — Core user + identity + procedure columns. */
export type OnboardingWorkerRow = {
  userId: string
  name: string
  email: string
  statusId: string
  statusKey: string
  /** Display label for the people table (falls back to status name). */
  statusName: string
  phone: string
  driverCode: string
  eventCount: number
  noteCount: number
  /** Event stack column: each event’s kind and eventDate. */
  eventStack: OnboardingWorkerEventStackItem[]
  /** Notes column: latest note body (empty when none). */
  latestNoteBody: string
  /** Log column: subject of the mail log with the latest sentAt (empty when none). */
  latestMailSubject: string
  updatedAt: Date | null
}

export type OnboardingTrainingReportRecord = {
  id: string
  traineeUserId: string
  instructorUserId: string
  reportDate: string
  depotKey: string
  depotLabel: string
  trainingDay: string
  plate: string
  rounds: number
  drove: boolean
  status: TrainingReportStatus
  passed: TrainingPassedValue
  note: string
  /** Always empty on the row; admin/PDF hydrate points from Forms. */
  checklist: TrainingChecklistSection[]
  /** Forms submission id for training points. */
  submissionId: string
  mediaId: string
  createdAt: Date
  updatedAt: Date
}

export type OnboardingTrainingSaveLogRecord = {
  id: string
  reportId: string
  actorUserId: string
  action: 'save'
  createdAt: Date
}

export type OnboardingQualificationRecord = {
  id: string
  userId: string
  source: TrainingQualificationSource
  qualifiedDate: string
  createdAt: Date
}

export type OnboardingQuizAttemptRecord = {
  id: string
  userId: string
  formDefinitionId: string
  attemptId: string
  passed: boolean
  resultNote: string
  createdAt: Date
}

export type OnboardingTrainerRecord = {
  id: string
  name: string
  phone: string
  linkedUserId: string
  createdAt: Date
  updatedAt: Date
}

export type OnboardingTrainerSlotRecord = {
  id: string
  instructorUserId: string
  slotDate: string
  slotIndex: number
  startTime: string
  locationCode: string
  traineeUserId: string
  kind: TrainerSlotKind
  status: TrainerSlotStatus
  /** Bound procedure event id; empty = calendar-only. */
  eventId: string
  createdAt: Date
  updatedAt: Date
}

/** Our instructor (identity.trainer=true) for calendar / event pickers. */
export type OnboardingInstructorPerson = {
  userId: string
  label: string
  phone: string
}

/** Document slot on the person — date only; file is a Media id. */
export type OnboardingDocumentSlotRecord = {
  id: string
  userId: string
  kind: OnboardingDocumentKind
  mediaId: string
  /** YYYY-MM-DD or empty (missing, not expired). */
  validUntil: string
  createdAt: Date
  updatedAt: Date
}
