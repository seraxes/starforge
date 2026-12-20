/**
 * product:onboarding account doors — DB path for export / hide / purge.
 *
 * Exposed on `@/modules/onboarding/api.server` for `loadModuleDoor('onboarding-api-server')`.
 * Hide keeps rows. Purge deletes this user’s Onboarding rows (Core retention only).
 */

import 'server-only'

import { eq, inArray, or } from 'drizzle-orm'

import { db } from '@/core/db'

import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  OnboardingAccountTableName,
} from './account'
import { ONBOARDING_ACCOUNT_TABLE_NAMES } from './account'
import {
  sfOnboardingCalls,
  sfOnboardingDocumentSlots,
  sfOnboardingEvents,
  sfOnboardingFollowUps,
  sfOnboardingIdentityFacts,
  sfOnboardingMailLogs,
  sfOnboardingNotes,
  sfOnboardingOpenSteps,
  sfOnboardingQualifications,
  sfOnboardingQuizAttempts,
  sfOnboardingRequiredApprovals,
  sfOnboardingTrainers,
  sfOnboardingTrainerSlots,
  sfOnboardingTrainingReports,
  sfOnboardingTrainingSaveLogs,
} from '@/modules/onboarding/schema'

function emptyTables(): Record<OnboardingAccountTableName, unknown[]> {
  const tables = {} as Record<OnboardingAccountTableName, unknown[]>
  for (const name of ONBOARDING_ACCOUNT_TABLE_NAMES) {
    tables[name] = []
  }
  return tables
}

/**
 * Export this member’s Onboarding rows for account download.
 * Null when userId is empty.
 */
export async function exportOwnOnboardingRecordFromDb(
  userId: string,
  opts?: { now?: Date },
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = emptyTables()

  tables.sf_onboarding_statuses = []
  tables.sf_onboarding_status_unlocks = []
  tables.sf_onboarding_tags = []
  tables.sf_onboarding_depots = []
  tables.sf_onboarding_event_types = []
  tables.sf_onboarding_dashboard_tiles = []

  tables.sf_onboarding_required_approvals = await db
    .select()
    .from(sfOnboardingRequiredApprovals)
    .where(
      or(
        eq(sfOnboardingRequiredApprovals.userId, id),
        eq(sfOnboardingRequiredApprovals.approvedByUserId, id),
      )!,
    )

  tables.sf_onboarding_open_steps = await db
    .select()
    .from(sfOnboardingOpenSteps)
    .where(eq(sfOnboardingOpenSteps.userId, id))

  tables.sf_onboarding_identity_facts = await db
    .select()
    .from(sfOnboardingIdentityFacts)
    .where(eq(sfOnboardingIdentityFacts.userId, id))

  tables.sf_onboarding_events = await db
    .select()
    .from(sfOnboardingEvents)
    .where(
      or(
        eq(sfOnboardingEvents.userId, id),
        eq(sfOnboardingEvents.instructorUserId, id),
        eq(sfOnboardingEvents.outcomeActorUserId, id),
      )!,
    )

  tables.sf_onboarding_notes = await db
    .select()
    .from(sfOnboardingNotes)
    .where(
      or(eq(sfOnboardingNotes.userId, id), eq(sfOnboardingNotes.authorUserId, id))!,
    )

  tables.sf_onboarding_follow_ups = await db
    .select()
    .from(sfOnboardingFollowUps)
    .where(eq(sfOnboardingFollowUps.userId, id))

  tables.sf_onboarding_calls = await db
    .select()
    .from(sfOnboardingCalls)
    .where(eq(sfOnboardingCalls.userId, id))

  tables.sf_onboarding_mail_logs = await db
    .select()
    .from(sfOnboardingMailLogs)
    .where(
      or(
        eq(sfOnboardingMailLogs.userId, id),
        eq(sfOnboardingMailLogs.senderUserId, id),
      )!,
    )

  tables.sf_onboarding_training_reports = await db
    .select()
    .from(sfOnboardingTrainingReports)
    .where(
      or(
        eq(sfOnboardingTrainingReports.traineeUserId, id),
        eq(sfOnboardingTrainingReports.instructorUserId, id),
      )!,
    )

  const exportedReportIds = (
    tables.sf_onboarding_training_reports as { id: string }[]
  ).map((row) => row.id)

  tables.sf_onboarding_training_save_logs =
    exportedReportIds.length > 0
      ? await db
          .select()
          .from(sfOnboardingTrainingSaveLogs)
          .where(
            or(
              eq(sfOnboardingTrainingSaveLogs.actorUserId, id),
              inArray(sfOnboardingTrainingSaveLogs.reportId, exportedReportIds),
            )!,
          )
      : await db
          .select()
          .from(sfOnboardingTrainingSaveLogs)
          .where(eq(sfOnboardingTrainingSaveLogs.actorUserId, id))

  tables.sf_onboarding_qualifications = await db
    .select()
    .from(sfOnboardingQualifications)
    .where(eq(sfOnboardingQualifications.userId, id))

  tables.sf_onboarding_quiz_attempts = await db
    .select()
    .from(sfOnboardingQuizAttempts)
    .where(eq(sfOnboardingQuizAttempts.userId, id))

  tables.sf_onboarding_trainers = await db
    .select()
    .from(sfOnboardingTrainers)
    .where(eq(sfOnboardingTrainers.linkedUserId, id))

  tables.sf_onboarding_trainer_slots = await db
    .select()
    .from(sfOnboardingTrainerSlots)
    .where(
      or(
        eq(sfOnboardingTrainerSlots.instructorUserId, id),
        eq(sfOnboardingTrainerSlots.traineeUserId, id),
      )!,
    )

  tables.sf_onboarding_document_slots = await db
    .select()
    .from(sfOnboardingDocumentSlots)
    .where(eq(sfOnboardingDocumentSlots.userId, id))

  return { exportedAt: now.toISOString(), userId: id, tables }
}

/**
 * Member / Core hide door. Keeps every Onboarding row.
 * Never calls purge. Staff accounts are refused.
 */
export async function hideOwnedOnboardingContentInDb(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s Onboarding rows.
 * Not invoked by hideOwnedOnboardingContent.
 */
export async function purgeOwnOnboardingRecordFromDb(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  await db.transaction(async (tx) => {
    const traineeReportIds = (
      await tx
        .select({ id: sfOnboardingTrainingReports.id })
        .from(sfOnboardingTrainingReports)
        .where(eq(sfOnboardingTrainingReports.traineeUserId, userId))
    ).map((row) => row.id)

    if (traineeReportIds.length > 0) {
      await tx
        .delete(sfOnboardingTrainingSaveLogs)
        .where(
          or(
            eq(sfOnboardingTrainingSaveLogs.actorUserId, userId),
            inArray(sfOnboardingTrainingSaveLogs.reportId, traineeReportIds),
          )!,
        )
    } else {
      await tx
        .delete(sfOnboardingTrainingSaveLogs)
        .where(eq(sfOnboardingTrainingSaveLogs.actorUserId, userId))
    }

    await tx
      .delete(sfOnboardingTrainerSlots)
      .where(
        or(
          eq(sfOnboardingTrainerSlots.instructorUserId, userId),
          eq(sfOnboardingTrainerSlots.traineeUserId, userId),
        )!,
      )

    if (traineeReportIds.length > 0) {
      await tx
        .delete(sfOnboardingTrainingReports)
        .where(inArray(sfOnboardingTrainingReports.id, traineeReportIds))
    }
    await tx
      .update(sfOnboardingTrainingReports)
      .set({ instructorUserId: '' })
      .where(eq(sfOnboardingTrainingReports.instructorUserId, userId))

    await tx
      .delete(sfOnboardingRequiredApprovals)
      .where(eq(sfOnboardingRequiredApprovals.userId, userId))
    await tx
      .update(sfOnboardingRequiredApprovals)
      .set({ approvedByUserId: '' })
      .where(eq(sfOnboardingRequiredApprovals.approvedByUserId, userId))

    await tx
      .delete(sfOnboardingOpenSteps)
      .where(eq(sfOnboardingOpenSteps.userId, userId))

    await tx.delete(sfOnboardingNotes).where(eq(sfOnboardingNotes.userId, userId))
    await tx
      .update(sfOnboardingNotes)
      .set({ authorUserId: '' })
      .where(eq(sfOnboardingNotes.authorUserId, userId))

    await tx
      .delete(sfOnboardingFollowUps)
      .where(eq(sfOnboardingFollowUps.userId, userId))
    await tx.delete(sfOnboardingCalls).where(eq(sfOnboardingCalls.userId, userId))

    await tx
      .delete(sfOnboardingMailLogs)
      .where(eq(sfOnboardingMailLogs.userId, userId))
    await tx
      .update(sfOnboardingMailLogs)
      .set({ senderUserId: '' })
      .where(eq(sfOnboardingMailLogs.senderUserId, userId))

    await tx.delete(sfOnboardingEvents).where(eq(sfOnboardingEvents.userId, userId))
    await tx
      .update(sfOnboardingEvents)
      .set({ instructorUserId: '' })
      .where(eq(sfOnboardingEvents.instructorUserId, userId))
    await tx
      .update(sfOnboardingEvents)
      .set({ outcomeActorUserId: '' })
      .where(eq(sfOnboardingEvents.outcomeActorUserId, userId))

    await tx
      .delete(sfOnboardingQualifications)
      .where(eq(sfOnboardingQualifications.userId, userId))
    await tx
      .delete(sfOnboardingQuizAttempts)
      .where(eq(sfOnboardingQuizAttempts.userId, userId))
    await tx
      .delete(sfOnboardingDocumentSlots)
      .where(eq(sfOnboardingDocumentSlots.userId, userId))
    await tx
      .delete(sfOnboardingTrainers)
      .where(eq(sfOnboardingTrainers.linkedUserId, userId))
    await tx
      .delete(sfOnboardingIdentityFacts)
      .where(eq(sfOnboardingIdentityFacts.userId, userId))
  })

  return { ok: true, purged: true }
}
