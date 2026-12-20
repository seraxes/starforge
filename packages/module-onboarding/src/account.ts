/**
 * product:onboarding account doors — export / hide / purge.
 *
 * Core calls these through `loadModuleDoor('onboarding-api-server')`.
 * Hide keeps every registered table’s rows. Purge runs only when Core asks
 * after retention + final approval. This pack does not own the one-year clock.
 * A staff account is refused by the member hide flow (`staff_account`).
 *
 * Public absence while retained uses Core `sf_users.hiddenAt`.
 */

import type {
  OnboardingCallRecord,
  OnboardingDashboardTileRecord,
  OnboardingDepotRecord,
  OnboardingDocumentSlotRecord,
  OnboardingEventRecord,
  OnboardingEventTypeRecord,
  OnboardingFollowUpRecord,
  OnboardingMailLogRecord,
  OnboardingNoteRecord,
  OnboardingOpenStepRecord,
  OnboardingQualificationRecord,
  OnboardingQuizAttemptRecord,
  OnboardingRequiredApprovalRecord,
  OnboardingStatusRecord,
  OnboardingStatusUnlockRecord,
  OnboardingTagRecord,
  OnboardingTrainerRecord,
  OnboardingTrainerSlotRecord,
  OnboardingTrainingReportRecord,
  OnboardingTrainingSaveLogRecord,
} from './types'

/** Every `sf_onboarding_*` table must appear here with export, hide, and purge. */
export const ONBOARDING_ACCOUNT_TABLE_NAMES = [
  'sf_onboarding_statuses',
  'sf_onboarding_required_approvals',
  'sf_onboarding_status_unlocks',
  'sf_onboarding_open_steps',
  'sf_onboarding_identity_facts',
  'sf_onboarding_events',
  'sf_onboarding_notes',
  'sf_onboarding_follow_ups',
  'sf_onboarding_tags',
  'sf_onboarding_calls',
  'sf_onboarding_mail_logs',
  'sf_onboarding_training_reports',
  'sf_onboarding_training_save_logs',
  'sf_onboarding_qualifications',
  'sf_onboarding_quiz_attempts',
  'sf_onboarding_trainers',
  'sf_onboarding_trainer_slots',
  'sf_onboarding_depots',
  'sf_onboarding_event_types',
  'sf_onboarding_dashboard_tiles',
  'sf_onboarding_document_slots',
] as const

export type OnboardingAccountTableName =
  (typeof ONBOARDING_ACCOUNT_TABLE_NAMES)[number]

export type AccountStatusRow = OnboardingStatusRecord
export type AccountRequiredApprovalRow = OnboardingRequiredApprovalRecord
export type AccountStatusUnlockRow = OnboardingStatusUnlockRecord
export type AccountOpenStepRow = OnboardingOpenStepRecord
export type AccountIdentityRow = {
  userId: string
  statusId: string
  driverCode: string | null
  phone: string
  stationId: string
  homeRunAllow: boolean
  homeRunFreeKm: number
  trainer: boolean
  clearquote: string
  createdAt: Date
  updatedAt: Date
}
export type AccountEventRow = OnboardingEventRecord
export type AccountNoteRow = OnboardingNoteRecord
export type AccountFollowUpRow = OnboardingFollowUpRecord
export type AccountTagRow = OnboardingTagRecord
export type AccountCallRow = OnboardingCallRecord
export type AccountMailLogRow = OnboardingMailLogRecord
export type AccountTrainingReportRow = OnboardingTrainingReportRecord
export type AccountTrainingSaveLogRow = OnboardingTrainingSaveLogRecord
export type AccountQualificationRow = OnboardingQualificationRecord
export type AccountQuizAttemptRow = OnboardingQuizAttemptRecord
export type AccountTrainerRow = OnboardingTrainerRecord
export type AccountTrainerSlotRow = OnboardingTrainerSlotRecord
export type AccountDepotRow = OnboardingDepotRecord
export type AccountEventTypeRow = OnboardingEventTypeRecord
export type AccountDashboardTileRow = OnboardingDashboardTileRecord
export type AccountDocumentSlotRow = OnboardingDocumentSlotRecord

export type OnboardingAccountBag = {
  statuses: Map<string, AccountStatusRow>
  requiredApprovals: Map<string, AccountRequiredApprovalRow>
  statusUnlocks: Map<string, AccountStatusUnlockRow>
  openSteps: Map<string, AccountOpenStepRow>
  identityFacts: Map<string, AccountIdentityRow>
  events: Map<string, AccountEventRow>
  notes: Map<string, AccountNoteRow>
  followUps: Map<string, AccountFollowUpRow>
  tags: Map<string, AccountTagRow>
  calls: Map<string, AccountCallRow>
  mailLogs: Map<string, AccountMailLogRow>
  trainingReports: Map<string, AccountTrainingReportRow>
  trainingSaveLogs: Map<string, AccountTrainingSaveLogRow>
  qualifications: Map<string, AccountQualificationRow>
  quizAttempts: Map<string, AccountQuizAttemptRow>
  trainers: Map<string, AccountTrainerRow>
  trainerSlots: Map<string, AccountTrainerSlotRow>
  depots: Map<string, AccountDepotRow>
  eventTypes: Map<string, AccountEventTypeRow>
  dashboardTiles: Map<string, AccountDashboardTileRow>
  documentSlots: Map<string, AccountDocumentSlotRow>
}

export type OnboardingAccountTableHandlers = {
  table: OnboardingAccountTableName
  exportRows: (bag: OnboardingAccountBag, userId: string) => unknown[]
  /** Must keep rows. */
  hide: (bag: OnboardingAccountBag, userId: string, now: Date) => void
  /** Hard-delete this user’s rows from the table. */
  purge: (bag: OnboardingAccountBag, userId: string) => void
}

export type AccountDoorRefuseReason =
  | 'invalid'
  | 'disabled'
  | 'staff_account'
  | 'not_found'

export type AccountHideResult =
  | { ok: true; purged: false }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountPurgeResult =
  | { ok: true; purged: true }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountExportPayload = {
  exportedAt: string
  userId: string
  tables: Record<OnboardingAccountTableName, unknown[]>
}

/** Parse `pgTable('sf_onboarding_…')` names from Onboarding schema.ts source text. */
export function listSfOnboardingTablesFromSchemaSource(source: string): string[] {
  const found = new Set<string>()
  for (const match of source.matchAll(
    /pgTable\(\s*['"](sf_onboarding_[a-z0-9_]+)['"]/g,
  )) {
    const name = match[1]
    if (name) found.add(name)
  }
  return [...found].sort()
}

export function listRegisteredOnboardingAccountTables(): OnboardingAccountTableName[] {
  return [...ONBOARDING_ACCOUNT_TABLE_NAMES]
}

function emptyBag(): OnboardingAccountBag {
  return {
    statuses: new Map(),
    requiredApprovals: new Map(),
    statusUnlocks: new Map(),
    openSteps: new Map(),
    identityFacts: new Map(),
    events: new Map(),
    notes: new Map(),
    followUps: new Map(),
    tags: new Map(),
    calls: new Map(),
    mailLogs: new Map(),
    trainingReports: new Map(),
    trainingSaveLogs: new Map(),
    qualifications: new Map(),
    quizAttempts: new Map(),
    trainers: new Map(),
    trainerSlots: new Map(),
    depots: new Map(),
    eventTypes: new Map(),
    dashboardTiles: new Map(),
    documentSlots: new Map(),
  }
}

function traineeReportIds(bag: OnboardingAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.trainingReports.values()]
      .filter((row) => row.traineeUserId === userId)
      .map((row) => row.id),
  )
}

function exportedReportIds(bag: OnboardingAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.trainingReports.values()]
      .filter(
        (row) => row.traineeUserId === userId || row.instructorUserId === userId,
      )
      .map((row) => row.id),
  )
}

/** Registry: one entry per `sf_onboarding_*` table with export / hide / purge. */
export const ONBOARDING_ACCOUNT_REGISTRY: readonly OnboardingAccountTableHandlers[] =
  [
    {
      table: 'sf_onboarding_statuses',
      exportRows: () => [],
      hide: () => {
        /* site catalog — keep */
      },
      purge: () => {
        /* site catalog — not purged with a member */
      },
    },
    {
      table: 'sf_onboarding_required_approvals',
      exportRows: (bag, userId) =>
        [...bag.requiredApprovals.values()].filter(
          (row) => row.userId === userId || row.approvedByUserId === userId,
        ),
      hide: () => {
        /* keep rows — public absence uses Core sf_users.hiddenAt */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.requiredApprovals) {
          if (row.userId === userId) {
            bag.requiredApprovals.delete(id)
            continue
          }
          if (row.approvedByUserId === userId) {
            bag.requiredApprovals.set(id, { ...row, approvedByUserId: '' })
          }
        }
      },
    },
    {
      table: 'sf_onboarding_status_unlocks',
      exportRows: () => [],
      hide: () => {
        /* site catalog — keep */
      },
      purge: () => {
        /* site catalog — not purged with a member */
      },
    },
    {
      table: 'sf_onboarding_open_steps',
      exportRows: (bag, userId) =>
        [...bag.openSteps.values()].filter((row) => row.userId === userId),
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.openSteps) {
          if (row.userId === userId) bag.openSteps.delete(id)
        }
      },
    },
    {
      table: 'sf_onboarding_identity_facts',
      exportRows: (bag, userId) => {
        const row = bag.identityFacts.get(userId)
        return row ? [row] : []
      },
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        bag.identityFacts.delete(userId)
      },
    },
    {
      table: 'sf_onboarding_events',
      exportRows: (bag, userId) =>
        [...bag.events.values()].filter(
          (row) =>
            row.userId === userId ||
            row.instructorUserId === userId ||
            row.outcomeActorUserId === userId,
        ),
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.events) {
          if (row.userId === userId) {
            bag.events.delete(id)
            continue
          }
          if (row.instructorUserId === userId || row.outcomeActorUserId === userId) {
            bag.events.set(id, {
              ...row,
              instructorUserId:
                row.instructorUserId === userId ? '' : row.instructorUserId,
              outcomeActorUserId:
                row.outcomeActorUserId === userId ? '' : row.outcomeActorUserId,
            })
          }
        }
      },
    },
    {
      table: 'sf_onboarding_notes',
      exportRows: (bag, userId) =>
        [...bag.notes.values()].filter(
          (row) => row.userId === userId || row.authorUserId === userId,
        ),
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.notes) {
          if (row.userId === userId) {
            bag.notes.delete(id)
            continue
          }
          if (row.authorUserId === userId) {
            bag.notes.set(id, { ...row, authorUserId: '' })
          }
        }
      },
    },
    {
      table: 'sf_onboarding_follow_ups',
      exportRows: (bag, userId) =>
        [...bag.followUps.values()].filter((row) => row.userId === userId),
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.followUps) {
          if (row.userId === userId) bag.followUps.delete(id)
        }
      },
    },
    {
      table: 'sf_onboarding_tags',
      exportRows: () => [],
      hide: () => {
        /* site catalog — keep */
      },
      purge: () => {
        /* site catalog — not purged with a member */
      },
    },
    {
      table: 'sf_onboarding_calls',
      exportRows: (bag, userId) =>
        [...bag.calls.values()].filter((row) => row.userId === userId),
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.calls) {
          if (row.userId === userId) bag.calls.delete(id)
        }
      },
    },
    {
      table: 'sf_onboarding_mail_logs',
      exportRows: (bag, userId) =>
        [...bag.mailLogs.values()].filter(
          (row) => row.userId === userId || row.senderUserId === userId,
        ),
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.mailLogs) {
          if (row.userId === userId) {
            bag.mailLogs.delete(id)
            continue
          }
          if (row.senderUserId === userId) {
            bag.mailLogs.set(id, { ...row, senderUserId: '' })
          }
        }
      },
    },
    {
      table: 'sf_onboarding_training_reports',
      exportRows: (bag, userId) =>
        [...bag.trainingReports.values()].filter(
          (row) => row.traineeUserId === userId || row.instructorUserId === userId,
        ),
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.trainingReports) {
          if (row.traineeUserId === userId) {
            bag.trainingReports.delete(id)
            continue
          }
          if (row.instructorUserId === userId) {
            bag.trainingReports.set(id, { ...row, instructorUserId: '' })
          }
        }
      },
    },
    {
      table: 'sf_onboarding_training_save_logs',
      exportRows: (bag, userId) => {
        const reports = exportedReportIds(bag, userId)
        return [...bag.trainingSaveLogs.values()].filter(
          (row) => row.actorUserId === userId || reports.has(row.reportId),
        )
      },
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        const reports = traineeReportIds(bag, userId)
        for (const [id, row] of bag.trainingSaveLogs) {
          if (row.actorUserId === userId || reports.has(row.reportId)) {
            bag.trainingSaveLogs.delete(id)
          }
        }
      },
    },
    {
      table: 'sf_onboarding_qualifications',
      exportRows: (bag, userId) =>
        [...bag.qualifications.values()].filter((row) => row.userId === userId),
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.qualifications) {
          if (row.userId === userId) bag.qualifications.delete(id)
        }
      },
    },
    {
      table: 'sf_onboarding_quiz_attempts',
      exportRows: (bag, userId) =>
        [...bag.quizAttempts.values()].filter((row) => row.userId === userId),
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.quizAttempts) {
          if (row.userId === userId) bag.quizAttempts.delete(id)
        }
      },
    },
    {
      table: 'sf_onboarding_trainers',
      exportRows: (bag, userId) =>
        [...bag.trainers.values()].filter((row) => row.linkedUserId === userId),
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.trainers) {
          if (row.linkedUserId === userId) bag.trainers.delete(id)
        }
      },
    },
    {
      table: 'sf_onboarding_trainer_slots',
      exportRows: (bag, userId) =>
        [...bag.trainerSlots.values()].filter(
          (row) =>
            row.instructorUserId === userId || row.traineeUserId === userId,
        ),
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.trainerSlots) {
          if (row.instructorUserId === userId || row.traineeUserId === userId) {
            bag.trainerSlots.delete(id)
          }
        }
      },
    },
    {
      table: 'sf_onboarding_depots',
      exportRows: () => [],
      hide: () => {
        /* site catalog — keep */
      },
      purge: () => {
        /* site catalog — not purged with a member */
      },
    },
    {
      table: 'sf_onboarding_event_types',
      exportRows: () => [],
      hide: () => {
        /* site catalog — keep */
      },
      purge: () => {
        /* site catalog — not purged with a member */
      },
    },
    {
      table: 'sf_onboarding_dashboard_tiles',
      exportRows: () => [],
      hide: () => {
        /* site catalog — keep */
      },
      purge: () => {
        /* site catalog — not purged with a member */
      },
    },
    {
      table: 'sf_onboarding_document_slots',
      exportRows: (bag, userId) =>
        [...bag.documentSlots.values()].filter((row) => row.userId === userId),
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.documentSlots) {
          if (row.userId === userId) bag.documentSlots.delete(id)
        }
      },
    },
  ]

/**
 * GDPR-style export of this member’s Onboarding rows.
 * Returns null when userId is empty (caller treats as omit).
 */
export function exportOwnOnboardingRecord(
  bag: OnboardingAccountBag,
  userId: string,
  opts?: { now?: Date },
): AccountExportPayload | null {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = {} as Record<OnboardingAccountTableName, unknown[]>
  for (const handlers of ONBOARDING_ACCOUNT_REGISTRY) {
    tables[handlers.table] = handlers.exportRows(bag, id)
  }
  return {
    exportedAt: now.toISOString(),
    userId: id,
    tables,
  }
}

/**
 * Member / Core hide door. Keeps every table’s rows.
 * Never calls purge. Staff accounts are refused (`staff_account`).
 */
export function hideOwnedOnboardingContent(
  bag: OnboardingAccountBag,
  input: { userId: string; isStaff?: boolean },
  opts?: { now?: Date },
): AccountHideResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }

  const now = opts?.now ?? new Date()
  for (const handlers of ONBOARDING_ACCOUNT_REGISTRY) {
    handlers.hide(bag, userId, now)
  }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s rows from every registered table.
 * Not called by the member hide flow. Save logs run before training reports so ownership is known.
 */
export function purgeOwnOnboardingRecord(
  bag: OnboardingAccountBag,
  input: { userId: string },
): AccountPurgeResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  const byTable = new Map(
    ONBOARDING_ACCOUNT_REGISTRY.map((row) => [row.table, row]),
  )
  const order: OnboardingAccountTableName[] = [
    'sf_onboarding_training_save_logs',
    'sf_onboarding_trainer_slots',
    'sf_onboarding_training_reports',
    'sf_onboarding_required_approvals',
    'sf_onboarding_open_steps',
    'sf_onboarding_notes',
    'sf_onboarding_follow_ups',
    'sf_onboarding_calls',
    'sf_onboarding_mail_logs',
    'sf_onboarding_events',
    'sf_onboarding_qualifications',
    'sf_onboarding_quiz_attempts',
    'sf_onboarding_document_slots',
    'sf_onboarding_trainers',
    'sf_onboarding_identity_facts',
    'sf_onboarding_statuses',
    'sf_onboarding_status_unlocks',
    'sf_onboarding_tags',
    'sf_onboarding_depots',
    'sf_onboarding_event_types',
    'sf_onboarding_dashboard_tiles',
  ]
  for (const table of order) {
    byTable.get(table)?.purge(bag, userId)
  }
  return { ok: true, purged: true }
}

/**
 * In-memory account bag for unit tests.
 * Optional `onPurge` / `onHide` let tests assert the member path never purges.
 */
export function createAccountMemory(opts?: {
  now?: () => Date
  onPurge?: (userId: string) => void
  onHide?: (userId: string) => void
}): {
  bag: OnboardingAccountBag
  exportOwn: (userId: string) => AccountExportPayload | null
  hideOwned: (input: { userId: string; isStaff?: boolean }) => AccountHideResult
  purgeOwn: (input: { userId: string }) => AccountPurgeResult
  seedStatus: (row: AccountStatusRow) => void
  seedIdentity: (row: AccountIdentityRow) => void
  seedEvent: (row: AccountEventRow) => void
  seedNote: (row: AccountNoteRow) => void
  seedOpenStep: (row: AccountOpenStepRow) => void
  seedDocumentSlot: (row: AccountDocumentSlotRow) => void
  countOwnedEvents: (userId: string) => number
  countOwnedIdentity: (userId: string) => number
} {
  const bag = emptyBag()
  const now = opts?.now ?? (() => new Date())

  return {
    bag,
    exportOwn: (userId) =>
      exportOwnOnboardingRecord(bag, userId, { now: now() }),
    hideOwned: (input) => {
      opts?.onHide?.(input.userId.trim())
      return hideOwnedOnboardingContent(bag, input, { now: now() })
    },
    purgeOwn: (input) => {
      opts?.onPurge?.(input.userId.trim())
      return purgeOwnOnboardingRecord(bag, input)
    },
    seedStatus: (row) => {
      bag.statuses.set(row.id, row)
    },
    seedIdentity: (row) => {
      bag.identityFacts.set(row.userId, row)
    },
    seedEvent: (row) => {
      bag.events.set(row.id, row)
    },
    seedNote: (row) => {
      bag.notes.set(row.id, row)
    },
    seedOpenStep: (row) => {
      bag.openSteps.set(row.id, row)
    },
    seedDocumentSlot: (row) => {
      bag.documentSlots.set(row.id, row)
    },
    countOwnedEvents: (userId) =>
      [...bag.events.values()].filter((row) => row.userId === userId).length,
    countOwnedIdentity: (userId) => (bag.identityFacts.has(userId) ? 1 : 0),
  }
}
