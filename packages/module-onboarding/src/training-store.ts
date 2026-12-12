/**
 * Training reports, save log, qualifications, quiz attempts, trainers, slots.
 * Checklist / quiz pass never touches identity statusId.
 */

import 'server-only'

import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'
import { sfUsers } from '@/core/db/schema'
import { ingestImageUpload } from '@/core/media/ingest'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import type { FormSubmissionPayload } from '@/modules/forms/api'
import {
  createFormSubmissionForUser,
  listLatestFormSubmissionForUser,
  updateLatestFormSubmissionForUser,
} from '@/modules/forms/api.server'

import {
  sfOnboardingIdentityFacts,
  sfOnboardingQualifications,
  sfOnboardingQuizAttempts,
  sfOnboardingTrainerSlots,
  sfOnboardingTrainers,
  sfOnboardingTrainingReports,
  sfOnboardingTrainingSaveLogs,
} from '@/modules/onboarding/schema'
import { getIdentityFacts } from './store'
import {
  resolveTrainingReportMediaId,
  type TrainingDocumentsRenderDoorResult,
  type TrainingDocumentsRenderInput,
} from './training-documents-bridge'
import {
  DEFAULT_ONBOARDING_TRAINING_POINTS_FORM_ID,
  ensureOnboardingTrainingPointsFormSeeded,
} from './training-form'
import { renderTrainingReportPdf } from './training-pdf'
import {
  isTrainerSlotKind,
  isTrainerSlotStatus,
  isTrainingPassedValue,
  isTrainingQualificationSource,
  isTrainingReportStatus,
  planQualificationOnChecklistPass,
  planQualificationOnQuizResult,
  trainingChecklistFromSubmissionPayload,
  trainingPointsPayloadFromSections,
  trainingReportChecklistForStorage,
  validateQuizAttemptFields,
  validateTrainerPersonFields,
  planBoundTrainerSlotFromEvent,
  validateTrainerSlotFields,
  validateTrainingReportFields,
  type QuizAttemptFieldInput,
  type TrainerPersonFieldInput,
  type TrainerSlotFieldInput,
  type TrainerSlotKind,
  type TrainerSlotStatus,
  type TrainingChecklistSection,
  type TrainingPassedValue,
  type TrainingQualificationSource,
  type TrainingReportFieldInput,
  type TrainingReportStatus,
} from './training-rules'
import type {
  OnboardingEventRecord,
  OnboardingInstructorPerson,
  OnboardingQualificationRecord,
  OnboardingQuizAttemptRecord,
  OnboardingTrainerRecord,
  OnboardingTrainerSlotRecord,
  OnboardingTrainingReportRecord,
  OnboardingTrainingSaveLogRecord,
} from './types'

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '')}`
}

function mapReport(
  row: typeof sfOnboardingTrainingReports.$inferSelect,
): OnboardingTrainingReportRecord {
  const status: TrainingReportStatus = isTrainingReportStatus(row.status) ? row.status : 'open'
  const passed: TrainingPassedValue = isTrainingPassedValue(row.passed)
    ? ((row.passed ?? '') as TrainingPassedValue)
    : ''
  return {
    id: row.id,
    traineeUserId: (row.traineeUserId ?? '').trim(),
    instructorUserId: (row.instructorUserId ?? '').trim(),
    reportDate: (row.reportDate ?? '').trim(),
    depotKey: (row.depotKey ?? '').trim(),
    depotLabel: (row.depotLabel ?? '').trim(),
    trainingDay: (row.trainingDay ?? '').trim(),
    plate: (row.plate ?? '').trim(),
    rounds:
      typeof row.rounds === 'number' && Number.isFinite(row.rounds) ? Math.floor(row.rounds) : 0,
    drove: row.drove === true,
    status,
    passed,
    note: (row.note ?? '').trim(),
    // Points live in Forms — the report column stays empty.
    checklist: [],
    submissionId: (row.submissionId ?? '').trim(),
    mediaId: (row.mediaId ?? '').trim(),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

/**
 * Load training points for a report from Forms.
 * Missing submission → null (caller renders no points).
 */
export async function loadTrainingPointsForReport(
  report: Pick<OnboardingTrainingReportRecord, 'traineeUserId' | 'submissionId'>,
): Promise<TrainingChecklistSection[] | null> {
  const traineeUserId = report.traineeUserId.trim()
  if (!traineeUserId) return null

  await ensureOnboardingTrainingPointsFormSeeded()
  const definitionId = DEFAULT_ONBOARDING_TRAINING_POINTS_FORM_ID
  const latest = await listLatestFormSubmissionForUser(traineeUserId, definitionId)
  if (!latest) return null
  return trainingChecklistFromSubmissionPayload(
    latest.payload as Record<string, unknown>,
  )
}

async function persistTrainingPointsSubmission(input: {
  traineeUserId: string
  sections: TrainingChecklistSection[]
}): Promise<{ ok: true; submissionId: string } | { ok: false; error: string }> {
  await ensureOnboardingTrainingPointsFormSeeded()
  const definitionId = DEFAULT_ONBOARDING_TRAINING_POINTS_FORM_ID
  const payload = trainingPointsPayloadFromSections(
    input.sections,
  ) as FormSubmissionPayload

  const existing = await listLatestFormSubmissionForUser(input.traineeUserId, definitionId)
  const saved = existing
    ? await updateLatestFormSubmissionForUser(input.traineeUserId, definitionId, payload)
    : await createFormSubmissionForUser(input.traineeUserId, definitionId, payload)

  if (!saved?.id) {
    return { ok: false, error: 'Could not store training points in Forms.' }
  }
  return { ok: true, submissionId: saved.id }
}

function mapSaveLog(
  row: typeof sfOnboardingTrainingSaveLogs.$inferSelect,
): OnboardingTrainingSaveLogRecord {
  return {
    id: row.id,
    reportId: row.reportId,
    actorUserId: (row.actorUserId ?? '').trim(),
    action: 'save',
    createdAt: row.createdAt,
  }
}

function mapQualification(
  row: typeof sfOnboardingQualifications.$inferSelect,
): OnboardingQualificationRecord {
  const source: TrainingQualificationSource = isTrainingQualificationSource(row.source)
    ? row.source
    : 'checklist'
  return {
    id: row.id,
    userId: row.userId,
    source,
    qualifiedDate: (row.qualifiedDate ?? '').trim(),
    createdAt: row.createdAt,
  }
}

function mapQuizAttempt(
  row: typeof sfOnboardingQuizAttempts.$inferSelect,
): OnboardingQuizAttemptRecord {
  return {
    id: row.id,
    userId: row.userId,
    formDefinitionId: (row.formDefinitionId ?? '').trim(),
    attemptId: (row.attemptId ?? '').trim(),
    passed: row.passed === true,
    resultNote: (row.resultNote ?? '').trim(),
    createdAt: row.createdAt,
  }
}

function mapTrainer(row: typeof sfOnboardingTrainers.$inferSelect): OnboardingTrainerRecord {
  return {
    id: row.id,
    name: (row.name ?? '').trim(),
    phone: (row.phone ?? '').trim(),
    linkedUserId: (row.linkedUserId ?? '').trim(),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapTrainerSlot(
  row: typeof sfOnboardingTrainerSlots.$inferSelect,
): OnboardingTrainerSlotRecord {
  const kind: TrainerSlotKind = isTrainerSlotKind(row.kind) ? row.kind : 'ridealong'
  const status: TrainerSlotStatus = isTrainerSlotStatus(row.status) ? row.status : 'pending'
  return {
    id: row.id,
    instructorUserId: (row.instructorUserId ?? '').trim(),
    slotDate: (row.slotDate ?? '').trim(),
    slotIndex:
      typeof row.slotIndex === 'number' && Number.isFinite(row.slotIndex)
        ? Math.floor(row.slotIndex)
        : 1,
    startTime: (row.startTime ?? '').trim(),
    locationCode: (row.locationCode ?? '').trim(),
    traineeUserId: (row.traineeUserId ?? '').trim(),
    kind,
    status,
    eventId: (row.eventId ?? '').trim(),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function hasQualification(
  userId: string,
  source: TrainingQualificationSource,
): Promise<boolean> {
  const rows = await db
    .select({ id: sfOnboardingQualifications.id })
    .from(sfOnboardingQualifications)
    .where(
      and(
        eq(sfOnboardingQualifications.userId, userId),
        eq(sfOnboardingQualifications.source, source),
      ),
    )
    .limit(1)
  return Boolean(rows[0])
}

async function insertQualificationIfNeeded(input: {
  userId: string
  source: TrainingQualificationSource
  qualifiedDate: string
  createQualification: boolean
}): Promise<OnboardingQualificationRecord | null> {
  if (!input.createQualification) return null
  const id = newId('obqual')
  await db.insert(sfOnboardingQualifications).values({
    id,
    userId: input.userId,
    source: input.source,
    qualifiedDate: input.qualifiedDate,
  })
  const rows = await db
    .select()
    .from(sfOnboardingQualifications)
    .where(eq(sfOnboardingQualifications.id, id))
    .limit(1)
  return rows[0] ? mapQualification(rows[0]) : null
}

async function readStatusId(userId: string): Promise<string> {
  const facts = await getIdentityFacts(userId)
  return (facts?.statusId ?? '').trim()
}

/**
 * Advanced must not static-import advanced — load Documents through the Core
 * door slot (`loadModuleDoor('documents-api-server')` → api.server
 * `renderDocumentTemplate`). Same pattern as Marketplace → Social share.
 */
type DocumentsRenderDoor = {
  renderDocumentTemplate: (
    input: TrainingDocumentsRenderInput,
  ) => Promise<TrainingDocumentsRenderDoorResult>
}

async function loadDocumentsRenderDoor(): Promise<DocumentsRenderDoor | null> {
  try {
    const { loadModuleDoor } = await import('@/generated/module-registry.server')
    const door = await loadModuleDoor('documents-api-server')
    if (!door || typeof door.renderDocumentTemplate !== 'function') return null
    return door as unknown as DocumentsRenderDoor
  } catch {
    return null
  }
}

async function renderViaDocumentsDoor(
  args: TrainingDocumentsRenderInput,
): Promise<TrainingDocumentsRenderDoorResult> {
  const door = await loadDocumentsRenderDoor()
  if (!door) return { ok: false, reason: 'disabled' }
  return door.renderDocumentTemplate(args)
}

/** Pack-local PDF bytes → Media. Used when Documents is off. */
async function storePackLocalReportPdf(
  report: OnboardingTrainingReportRecord,
  points: TrainingChecklistSection[],
): Promise<string> {
  const bytes = renderTrainingReportPdf(report, points)
  const file = new File(
    [new Uint8Array(bytes)],
    `training-report-${report.id}.pdf`,
    { type: 'application/pdf' },
  )
  const saved = await ingestImageUpload({
    file,
    alt: `Training report ${report.id}`,
    purpose: 'other',
    formAttachment: true,
    decodeToWebp: false,
    resize: false,
  })
  return saved.id
}

/**
 * Documents on → renderDocumentTemplate; off → pack-local PDF.
 * Authz disabled while Documents is on → leave mediaId unchanged (null).
 */
async function resolveReportPdfMediaId(
  report: OnboardingTrainingReportRecord,
  points: TrainingChecklistSection[],
  opts: { authorized: boolean; createdBy: string },
): Promise<string | null> {
  const settings = await getSiteSettings()
  const documentsEnabled = isCatalogModuleEnabled(settings, MODULE_IDS.documents)

  const resolved = await resolveTrainingReportMediaId(
    { documentsEnabled },
    {
      report,
      authorized: opts.authorized,
      createdBy: opts.createdBy,
      title: 'Training report',
    },
    {
      renderViaDocuments: renderViaDocumentsDoor,
      renderPackLocal: async () => storePackLocalReportPdf(report, points),
    },
  )

  if (resolved.action === 'leave_unchanged') return null
  return resolved.mediaId
}

export async function listTrainingReports(filter?: {
  traineeUserId?: string
}): Promise<OnboardingTrainingReportRecord[]> {
  const trainee = (filter?.traineeUserId ?? '').trim()
  const rows = trainee
    ? await db
        .select()
        .from(sfOnboardingTrainingReports)
        .where(eq(sfOnboardingTrainingReports.traineeUserId, trainee))
        .orderBy(desc(sfOnboardingTrainingReports.reportDate), desc(sfOnboardingTrainingReports.createdAt))
    : await db
        .select()
        .from(sfOnboardingTrainingReports)
        .orderBy(desc(sfOnboardingTrainingReports.reportDate), desc(sfOnboardingTrainingReports.createdAt))
  return rows.map(mapReport)
}

export async function getTrainingReportById(
  reportId: string,
): Promise<OnboardingTrainingReportRecord | null> {
  const id = reportId.trim()
  if (!id) return null
  const rows = await db
    .select()
    .from(sfOnboardingTrainingReports)
    .where(eq(sfOnboardingTrainingReports.id, id))
    .limit(1)
  return rows[0] ? mapReport(rows[0]) : null
}

export async function listQualifications(filter?: {
  userId?: string
}): Promise<OnboardingQualificationRecord[]> {
  const userId = (filter?.userId ?? '').trim()
  const rows = userId
    ? await db
        .select()
        .from(sfOnboardingQualifications)
        .where(eq(sfOnboardingQualifications.userId, userId))
        .orderBy(desc(sfOnboardingQualifications.qualifiedDate), desc(sfOnboardingQualifications.createdAt))
    : await db
        .select()
        .from(sfOnboardingQualifications)
        .orderBy(desc(sfOnboardingQualifications.qualifiedDate), desc(sfOnboardingQualifications.createdAt))
  return rows.map(mapQualification)
}

export async function listTrainerSlots(filter?: {
  instructorUserId?: string
  slotDate?: string
}): Promise<OnboardingTrainerSlotRecord[]> {
  const instructor = (filter?.instructorUserId ?? '').trim()
  const slotDate = (filter?.slotDate ?? '').trim()
  let rows
  if (instructor && slotDate) {
    rows = await db
      .select()
      .from(sfOnboardingTrainerSlots)
      .where(
        and(
          eq(sfOnboardingTrainerSlots.instructorUserId, instructor),
          eq(sfOnboardingTrainerSlots.slotDate, slotDate),
        ),
      )
      .orderBy(asc(sfOnboardingTrainerSlots.slotIndex))
  } else if (instructor) {
    rows = await db
      .select()
      .from(sfOnboardingTrainerSlots)
      .where(eq(sfOnboardingTrainerSlots.instructorUserId, instructor))
      .orderBy(desc(sfOnboardingTrainerSlots.slotDate), asc(sfOnboardingTrainerSlots.slotIndex))
  } else if (slotDate) {
    rows = await db
      .select()
      .from(sfOnboardingTrainerSlots)
      .where(eq(sfOnboardingTrainerSlots.slotDate, slotDate))
      .orderBy(asc(sfOnboardingTrainerSlots.slotIndex))
  } else {
    rows = await db
      .select()
      .from(sfOnboardingTrainerSlots)
      .orderBy(desc(sfOnboardingTrainerSlots.slotDate), asc(sfOnboardingTrainerSlots.slotIndex))
  }
  return rows.map(mapTrainerSlot)
}

export async function listTrainers(): Promise<OnboardingTrainerRecord[]> {
  const rows = await db
    .select()
    .from(sfOnboardingTrainers)
    .orderBy(asc(sfOnboardingTrainers.name))
  return rows.map(mapTrainer)
}

/** Display name + phone for an internal instructor (confirm mail). */
export async function resolveInstructorContact(
  instructorUserId: string,
): Promise<{ name: string; phone: string } | null> {
  const id = instructorUserId.trim()
  if (!id) return null
  const facts = await getIdentityFacts(id)
  if (!facts?.trainer) return null
  const users = await db
    .select({ name: sfUsers.name, email: sfUsers.email })
    .from(sfUsers)
    .where(eq(sfUsers.id, id))
    .limit(1)
  const user = users[0]
  return {
    name: (user?.name || user?.email || id).trim(),
    phone: (facts.phone ?? '').trim(),
  }
}

/** Our instructors — identity.trainer=true Core users (calendar / event pickers). */
export async function listInstructorPeople(): Promise<OnboardingInstructorPerson[]> {
  const facts = await db
    .select({
      userId: sfOnboardingIdentityFacts.userId,
      phone: sfOnboardingIdentityFacts.phone,
    })
    .from(sfOnboardingIdentityFacts)
    .where(eq(sfOnboardingIdentityFacts.trainer, true))
  if (facts.length === 0) return []

  const userIds = facts.map((f) => f.userId)
  const users = await db
    .select({ id: sfUsers.id, name: sfUsers.name, email: sfUsers.email })
    .from(sfUsers)
    .where(inArray(sfUsers.id, userIds))
  const userById = new Map(users.map((u) => [u.id, u]))

  const rows: OnboardingInstructorPerson[] = facts.map((f) => {
    const user = userById.get(f.userId)
    const label = (user?.name || user?.email || f.userId).trim()
    return {
      userId: f.userId,
      label,
      phone: (f.phone ?? '').trim(),
    }
  })
  rows.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
  return rows
}

/** Cancel / unlink slots bound to a procedure event. */
export async function clearSlotsForEvent(eventId: string): Promise<void> {
  const id = eventId.trim()
  if (!id) return
  await db
    .update(sfOnboardingTrainerSlots)
    .set({
      status: 'cancelled',
      eventId: '',
      updatedAt: new Date(),
    })
    .where(eq(sfOnboardingTrainerSlots.eventId, id))
}

/**
 * Create or update the trainer slot bound to an internal instructor event.
 * Instructor must already be identity.trainer=true (caller gated via planEventTrainerAssign).
 */
export async function syncSlotForEvent(
  event: OnboardingEventRecord,
): Promise<{ ok: true; slot: OnboardingTrainerSlotRecord } | { ok: false; error: string }> {
  const eventId = event.id.trim()
  const instructorUserId = event.instructorUserId.trim()
  const eventDate = event.eventDate.trim()
  if (!eventId || !instructorUserId || !eventDate) {
    return { ok: false, error: 'Event, instructor, and date are required to sync a trainer slot.' }
  }

  const existingRows = await db
    .select()
    .from(sfOnboardingTrainerSlots)
    .where(eq(sfOnboardingTrainerSlots.eventId, eventId))
    .limit(1)
  const existing = existingRows[0] ? mapTrainerSlot(existingRows[0]) : null

  const planned = planBoundTrainerSlotFromEvent({
    eventId,
    instructorUserId,
    traineeUserId: event.userId,
    eventDate,
    eventTime: event.eventTime,
    location: event.location,
    existingSlotIndex: existing?.slotIndex,
  })

  if (existing) {
    return updateTrainerSlot(existing.id, {
      ...planned,
      status: existing.status === 'cancelled' ? 'pending' : existing.status,
    })
  }

  // Find a free slot index 1–3 for that instructor/date.
  const daySlots = await db
    .select()
    .from(sfOnboardingTrainerSlots)
    .where(
      and(
        eq(sfOnboardingTrainerSlots.instructorUserId, instructorUserId),
        eq(sfOnboardingTrainerSlots.slotDate, eventDate),
      ),
    )
  const used = new Set(daySlots.map((s) => s.slotIndex))
  let slotIndex = 1
  while (slotIndex <= 3 && used.has(slotIndex)) slotIndex += 1
  if (slotIndex > 3) {
    return { ok: false, error: 'That instructor already has 3 slots on that date.' }
  }

  return createTrainerSlot({
    ...planned,
    slotIndex,
    status: 'pending',
  })
}

export async function listQuizAttemptsForUser(
  userId: string,
): Promise<OnboardingQuizAttemptRecord[]> {
  const id = userId.trim()
  if (!id) return []
  const rows = await db
    .select()
    .from(sfOnboardingQuizAttempts)
    .where(eq(sfOnboardingQuizAttempts.userId, id))
    .orderBy(desc(sfOnboardingQuizAttempts.createdAt))
  return rows.map(mapQuizAttempt)
}

export async function listSaveLogsForReport(
  reportId: string,
): Promise<OnboardingTrainingSaveLogRecord[]> {
  const id = reportId.trim()
  if (!id) return []
  const rows = await db
    .select()
    .from(sfOnboardingTrainingSaveLogs)
    .where(eq(sfOnboardingTrainingSaveLogs.reportId, id))
    .orderBy(desc(sfOnboardingTrainingSaveLogs.createdAt))
  return rows.map(mapSaveLog)
}

/**
 * Latest training result for the person card / door.
 * Prefers the newest report; falls back to newest quiz attempt.
 */
export async function getLatestTrainingResult(userId: string): Promise<{
  report: OnboardingTrainingReportRecord | null
  qualification: OnboardingQualificationRecord | null
  quizAttempt: OnboardingQuizAttemptRecord | null
  statusId: string
} | null> {
  const id = userId.trim()
  if (!id) return null
  const statusId = await readStatusId(id)
  const reports = await listTrainingReports({ traineeUserId: id })
  const quals = await listQualifications({ userId: id })
  const quizzes = await listQuizAttemptsForUser(id)
  return {
    report: reports[0] ?? null,
    qualification: quals[0] ?? null,
    quizAttempt: quizzes[0] ?? null,
    statusId,
  }
}

/**
 * Save (create or update) a training report.
 * Points go to Forms for the trainee; the report keeps submission id and an empty checklist.
 * On checklist pass → dated qualification (idempotent by source). Status unchanged.
 * Writes a save log. Renders PDF (Documents door when on, else pack-local) and stores mediaId.
 * `documentsAuthorized` defaults true for staff saves; false → Documents door disabled,
 * report mediaId left unchanged, no pack-local PDF.
 */
export async function saveTrainingReport(
  input: TrainingReportFieldInput & {
    id?: unknown
    actorUserId?: unknown
    documentsAuthorized?: unknown
  },
): Promise<
  | {
      ok: true
      report: OnboardingTrainingReportRecord
      qualificationCreated: boolean
      statusId: string
    }
  | { ok: false; error: string }
> {
  const existingId = String(input.id ?? '').trim()
  let defaults: Parameters<typeof validateTrainingReportFields>[1]
  let existingSubmissionId = ''
  if (existingId) {
    const existing = await getTrainingReportById(existingId)
    if (!existing) return { ok: false, error: 'Training report not found.' }
    existingSubmissionId = existing.submissionId
    const existingPoints = await loadTrainingPointsForReport(existing)
    defaults = {
      traineeUserId: existing.traineeUserId,
      instructorUserId: existing.instructorUserId,
      reportDate: existing.reportDate,
      depotKey: existing.depotKey,
      depotLabel: existing.depotLabel,
      trainingDay: existing.trainingDay,
      plate: existing.plate,
      rounds: existing.rounds,
      drove: existing.drove,
      status: existing.status,
      passed: existing.passed,
      note: existing.note,
      checklist: existingPoints ?? undefined,
    }
  }

  const validated = validateTrainingReportFields(input, defaults)
  if (!validated.ok) return validated
  const values = validated.values

  const pointsSaved = await persistTrainingPointsSubmission({
    traineeUserId: values.traineeUserId,
    sections: values.checklist,
  })
  if (!pointsSaved.ok) return pointsSaved
  const submissionId = pointsSaved.submissionId || existingSubmissionId

  const statusIdBefore = await readStatusId(values.traineeUserId)
  const alreadyQualified = await hasQualification(values.traineeUserId, 'checklist')
  const plan = planQualificationOnChecklistPass({
    statusId: statusIdBefore,
    passed: values.passed,
    reportDate: values.reportDate,
    hasQualificationForSource: alreadyQualified,
  })

  const id = existingId || newId('obtr')
  const actorUserId = String(input.actorUserId ?? '').trim()
  const emptyChecklist = trainingReportChecklistForStorage()

  if (existingId) {
    await db
      .update(sfOnboardingTrainingReports)
      .set({
        traineeUserId: values.traineeUserId,
        instructorUserId: values.instructorUserId,
        reportDate: values.reportDate,
        depotKey: values.depotKey,
        depotLabel: values.depotLabel,
        trainingDay: values.trainingDay,
        plate: values.plate,
        rounds: values.rounds,
        drove: values.drove,
        status: values.status,
        passed: values.passed,
        note: values.note,
        checklist: emptyChecklist,
        submissionId,
      })
      .where(eq(sfOnboardingTrainingReports.id, id))
  } else {
    await db.insert(sfOnboardingTrainingReports).values({
      id,
      traineeUserId: values.traineeUserId,
      instructorUserId: values.instructorUserId,
      reportDate: values.reportDate,
      depotKey: values.depotKey,
      depotLabel: values.depotLabel,
      trainingDay: values.trainingDay,
      plate: values.plate,
      rounds: values.rounds,
      drove: values.drove,
      status: values.status,
      passed: values.passed,
      note: values.note,
      checklist: emptyChecklist,
      submissionId,
      mediaId: '',
    })
  }

  await db.insert(sfOnboardingTrainingSaveLogs).values({
    id: newId('obtrlog'),
    reportId: id,
    actorUserId,
    action: 'save',
  })

  const qualification = await insertQualificationIfNeeded({
    userId: values.traineeUserId,
    source: plan.source,
    qualifiedDate: plan.qualifiedDate,
    createQualification: plan.createQualification,
  })

  // Never write identity status — assert plan status matches before.
  if (plan.statusId !== statusIdBefore) {
    return { ok: false, error: 'Training pass must not change status.' }
  }
  const statusAfter = await readStatusId(values.traineeUserId)
  if (statusAfter !== statusIdBefore) {
    // Defensive: restore if somehow mutated (should never happen).
    await db
      .update(sfOnboardingIdentityFacts)
      .set({ statusId: statusIdBefore })
      .where(eq(sfOnboardingIdentityFacts.userId, values.traineeUserId))
  }

  let report = await getTrainingReportById(id)
  if (!report) return { ok: false, error: 'Training report save failed.' }

  const documentsAuthorized =
    input.documentsAuthorized === undefined
      ? true
      : input.documentsAuthorized === true || input.documentsAuthorized === '1'

  try {
    const mediaId = await resolveReportPdfMediaId(report, values.checklist, {
      authorized: documentsAuthorized,
      createdBy: actorUserId,
    })
    if (mediaId != null) {
      await db
        .update(sfOnboardingTrainingReports)
        .set({ mediaId })
        .where(eq(sfOnboardingTrainingReports.id, id))
      report = (await getTrainingReportById(id)) ?? { ...report, mediaId }
    }
  } catch (err) {
    console.error('[onboarding] training PDF media store failed', err)
  }

  return {
    ok: true,
    report,
    qualificationCreated: Boolean(qualification),
    statusId: statusIdBefore,
  }
}

/**
 * Record a Forms quiz attempt result. Questions stay in Forms.
 * Pass → dated qualification once. Fail → no qualification. Status unchanged.
 */
export async function recordQuizAttempt(
  input: QuizAttemptFieldInput,
): Promise<
  | {
      ok: true
      attempt: OnboardingQuizAttemptRecord
      qualificationCreated: boolean
      statusId: string
    }
  | { ok: false; error: string }
> {
  const validated = validateQuizAttemptFields(input)
  if (!validated.ok) return validated
  const values = validated.values

  const statusIdBefore = await readStatusId(values.userId)
  const alreadyQualified = await hasQualification(values.userId, 'quiz')
  const plan = planQualificationOnQuizResult({
    statusId: statusIdBefore,
    passed: values.passed,
    hasQualificationForSource: alreadyQualified,
  })

  const id = newId('obquiz')
  await db.insert(sfOnboardingQuizAttempts).values({
    id,
    userId: values.userId,
    formDefinitionId: values.formDefinitionId,
    attemptId: values.attemptId,
    passed: values.passed,
    resultNote: values.resultNote,
  })

  const qualification = await insertQualificationIfNeeded({
    userId: values.userId,
    source: plan.source,
    qualifiedDate: plan.qualifiedDate,
    createQualification: plan.createQualification,
  })

  const statusAfter = await readStatusId(values.userId)
  if (statusAfter !== statusIdBefore) {
    await db
      .update(sfOnboardingIdentityFacts)
      .set({ statusId: statusIdBefore })
      .where(eq(sfOnboardingIdentityFacts.userId, values.userId))
  }

  const rows = await db
    .select()
    .from(sfOnboardingQuizAttempts)
    .where(eq(sfOnboardingQuizAttempts.id, id))
    .limit(1)
  const attempt = rows[0] ? mapQuizAttempt(rows[0]) : null
  if (!attempt) return { ok: false, error: 'Quiz attempt save failed.' }

  return {
    ok: true,
    attempt,
    qualificationCreated: Boolean(qualification),
    statusId: statusIdBefore,
  }
}

export async function upsertTrainer(
  input: TrainerPersonFieldInput & { id?: unknown },
): Promise<
  { ok: true; trainer: OnboardingTrainerRecord } | { ok: false; error: string }
> {
  const validated = validateTrainerPersonFields(input)
  if (!validated.ok) return validated
  const values = validated.values
  const existingId = String(input.id ?? '').trim()
  const id = existingId || newId('obtrainer')

  if (existingId) {
    await db
      .update(sfOnboardingTrainers)
      .set({
        name: values.name,
        phone: values.phone,
        linkedUserId: values.linkedUserId,
      })
      .where(eq(sfOnboardingTrainers.id, id))
  } else {
    await db.insert(sfOnboardingTrainers).values({
      id,
      name: values.name,
      phone: values.phone,
      linkedUserId: values.linkedUserId,
    })
  }

  const rows = await db
    .select()
    .from(sfOnboardingTrainers)
    .where(eq(sfOnboardingTrainers.id, id))
    .limit(1)
  const trainer = rows[0] ? mapTrainer(rows[0]) : null
  if (!trainer) return { ok: false, error: 'Trainer save failed.' }
  return { ok: true, trainer }
}

async function instructorIsTrainerFlag(instructorUserId: string): Promise<boolean> {
  const facts = await getIdentityFacts(instructorUserId.trim())
  return facts?.trainer === true
}

export async function createTrainerSlot(
  input: TrainerSlotFieldInput,
): Promise<
  { ok: true; slot: OnboardingTrainerSlotRecord } | { ok: false; error: string }
> {
  const instructorUserId = String(input.instructorUserId ?? '').trim()
  const instructorIsTrainer = instructorUserId
    ? await instructorIsTrainerFlag(instructorUserId)
    : false
  const validated = validateTrainerSlotFields(input, undefined, { instructorIsTrainer })
  if (!validated.ok) return validated
  const values = validated.values
  const id = newId('obtslot')

  try {
    await db.insert(sfOnboardingTrainerSlots).values({
      id,
      instructorUserId: values.instructorUserId,
      slotDate: values.slotDate,
      slotIndex: values.slotIndex,
      startTime: values.startTime,
      locationCode: values.locationCode,
      traineeUserId: values.traineeUserId,
      kind: values.kind,
      status: values.status,
      eventId: values.eventId,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (/unique|duplicate/i.test(message)) {
      return { ok: false, error: 'That instructor already has this slot index on that date.' }
    }
    throw err
  }

  const rows = await db
    .select()
    .from(sfOnboardingTrainerSlots)
    .where(eq(sfOnboardingTrainerSlots.id, id))
    .limit(1)
  const slot = rows[0] ? mapTrainerSlot(rows[0]) : null
  if (!slot) return { ok: false, error: 'Trainer slot save failed.' }
  return { ok: true, slot }
}

export async function updateTrainerSlot(
  slotId: string,
  input: TrainerSlotFieldInput,
): Promise<
  { ok: true; slot: OnboardingTrainerSlotRecord } | { ok: false; error: string }
> {
  const id = slotId.trim()
  if (!id) return { ok: false, error: 'Missing trainer slot id.' }
  const existingRows = await db
    .select()
    .from(sfOnboardingTrainerSlots)
    .where(eq(sfOnboardingTrainerSlots.id, id))
    .limit(1)
  const existing = existingRows[0] ? mapTrainerSlot(existingRows[0]) : null
  if (!existing) return { ok: false, error: 'Trainer slot not found.' }

  const nextInstructor = String(input.instructorUserId ?? existing.instructorUserId).trim()
  const instructorIsTrainer = nextInstructor
    ? await instructorIsTrainerFlag(nextInstructor)
    : false
  const validated = validateTrainerSlotFields(
    input,
    {
      instructorUserId: existing.instructorUserId,
      slotDate: existing.slotDate,
      slotIndex: existing.slotIndex,
      startTime: existing.startTime,
      locationCode: existing.locationCode,
      traineeUserId: existing.traineeUserId,
      kind: existing.kind,
      status: existing.status,
      eventId: existing.eventId,
    },
    { instructorIsTrainer },
  )
  if (!validated.ok) return validated
  const values = validated.values

  try {
    await db
      .update(sfOnboardingTrainerSlots)
      .set({
        instructorUserId: values.instructorUserId,
        slotDate: values.slotDate,
        slotIndex: values.slotIndex,
        startTime: values.startTime,
        locationCode: values.locationCode,
        traineeUserId: values.traineeUserId,
        kind: values.kind,
        status: values.status,
        eventId: values.eventId,
      })
      .where(eq(sfOnboardingTrainerSlots.id, id))
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (/unique|duplicate/i.test(message)) {
      return { ok: false, error: 'That instructor already has this slot index on that date.' }
    }
    throw err
  }

  const rows = await db
    .select()
    .from(sfOnboardingTrainerSlots)
    .where(eq(sfOnboardingTrainerSlots.id, id))
    .limit(1)
  const slot = rows[0] ? mapTrainerSlot(rows[0]) : null
  if (!slot) return { ok: false, error: 'Trainer slot save failed.' }
  return { ok: true, slot }
}
