/**
 * Service-issue import (Support S7 slice 2).
 * Normalizes only fields present on a real service-issue export onto the
 * comparer row keys already in tree. Import writes closed vehicle_fault
 * tickets only after reconcileServiceIssue passes. sourceKey is the
 * identity; a replay does not insert a second ticket. Answers stay in
 * Forms. Photos stay Media ids. Does not import db. Does not invent a
 * Joomla column map. Does not import another type.
 */

import { SUPPORT_KIND_FORM_IDS } from './kinds-seed'
import {
  reconcileServiceIssue,
  serviceIssueReconcilePassed,
  type ServiceIssueReconcileResult,
  type ServiceIssueRowKey,
} from './service-issue-reconcile'
import { supportReconcilePassed } from './support-import-gate'

export const SERVICE_ISSUE_KIND_KEY = 'vehicle_fault'
export const SERVICE_ISSUE_FORM_ID = SUPPORT_KIND_FORM_IDS.vehicle_fault
export const SERVICE_ISSUE_CLOSED_STATUS = 'done'

/** Columns present on the live service-issue export. */
export type ServiceIssueExportRow = {
  id?: unknown
  vehicle_id?: unknown
  issue_type?: unknown
  detail?: unknown
  note?: unknown
  status?: unknown
  recorded_at?: unknown
  created?: unknown
  created_by?: unknown
  modified?: unknown
  modified_by?: unknown
  sourceKey?: unknown
  vehicleKey?: unknown
  type?: unknown
}

/** Columns present on the live service-issue file export. */
export type ServiceIssueExportFile = {
  issue_id?: unknown
  path?: unknown
  original_name?: unknown
  ordering?: unknown
}

export type ServiceIssueFormAnswers = {
  vehicle: string
  type: string
  note: string
  photo_1: string
  photo_2: string
  photo_3: string
  photo_4: string
  photo_5: string
  photo_6: string
  photo_7: string
  photo_8: string
}

export type ImportedServiceIssueTicket = {
  sourceKey: string
  kindKey: typeof SERVICE_ISSUE_KIND_KEY
  status: typeof SERVICE_ISSUE_CLOSED_STATUS
  vehicleKey: string
  type: string
  note: string
  comparerStatus: string
  requesterUserId: string
  openedByUserId: string
  subjectKind: 'vehicle'
  subjectId: string
  subjectLabel: string
  title: string
  formDefinitionId: string
  formAnswers: ServiceIssueFormAnswers
  photoMediaIds: string[]
}

export type ServiceIssueImportResult =
  | {
      ok: true
      wrote: boolean
      inserted: number
      skipped: number
      systemOfRecord: 'starforge'
    }
  | {
      ok: false
      error: string
      wrote: false
      inserted: 0
      skipped: 0
      systemOfRecord: 'joomla'
    }

const LIVE_STATUS_TO_COMPARER: Record<string, string> = {
  submitted: 'new',
  new: 'new',
  in_progress: 'in_progress',
  waiting: 'waiting',
  done: 'done',
  rejected: 'rejected',
}

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function importRefusal(error: string): ServiceIssueImportResult {
  return {
    ok: false,
    error,
    wrote: false,
    inserted: 0,
    skipped: 0,
    systemOfRecord: 'joomla',
  }
}

function looksLikeExportRow(
  row: ServiceIssueExportRow | ServiceIssueRowKey,
): row is ServiceIssueExportRow {
  return 'id' in row || 'vehicle_id' in row || 'issue_type' in row
}

function comparerStatusFromExport(raw: unknown): string {
  const value = asTrimmed(raw)
  return LIVE_STATUS_TO_COMPARER[value] ?? value
}

function noteFromExport(row: ServiceIssueExportRow): string {
  return asTrimmed(row.note) || asTrimmed(row.detail) || asTrimmed(row.issue_type)
}

function emptyPhotoAnswers(): ServiceIssueFormAnswers {
  return {
    vehicle: '',
    type: '',
    note: '',
    photo_1: '',
    photo_2: '',
    photo_3: '',
    photo_4: '',
    photo_5: '',
    photo_6: '',
    photo_7: '',
    photo_8: '',
  }
}

/**
 * Normalize one real export row onto the comparer keys already in tree.
 * Uses only fields present on that export.
 */
export function normalizeServiceIssueExportRow(
  row: ServiceIssueExportRow | ServiceIssueRowKey,
): ServiceIssueRowKey & { requesterUserId: string } {
  if (!looksLikeExportRow(row)) {
    return {
      sourceKey: asTrimmed(row.sourceKey),
      vehicleKey: asTrimmed(row.vehicleKey),
      type: asTrimmed(row.type),
      note: asTrimmed(row.note),
      status: comparerStatusFromExport(row.status),
      requesterUserId: '',
    }
  }

  return {
    sourceKey: asTrimmed(row.id ?? row.sourceKey),
    vehicleKey: asTrimmed(row.vehicle_id ?? row.vehicleKey),
    type: asTrimmed(row.issue_type ?? row.type),
    note: noteFromExport(row),
    status: comparerStatusFromExport(row.status),
    requesterUserId: asTrimmed(row.created_by),
  }
}

export function normalizeServiceIssueExportRows(
  rows: readonly (ServiceIssueExportRow | ServiceIssueRowKey)[],
): Array<ServiceIssueRowKey & { requesterUserId: string }> {
  return rows.map(normalizeServiceIssueExportRow)
}

function photoMediaIdsForIssue(input: {
  sourceKey: string
  files: readonly ServiceIssueExportFile[]
  mediaIdsByPath: Readonly<Record<string, string>>
}): string[] {
  const matched = input.files
    .filter((file) => asTrimmed(file.issue_id) === input.sourceKey)
    .slice()
    .sort((a, b) => Number(a.ordering ?? 0) - Number(b.ordering ?? 0))

  const ids: string[] = []
  for (const file of matched) {
    const path = asTrimmed(file.path)
    const mediaId = asTrimmed(input.mediaIdsByPath[path])
    if (!mediaId) continue
    ids.push(mediaId)
    if (ids.length === 8) break
  }
  return ids
}

function formAnswersFor(
  row: ServiceIssueRowKey,
  photoMediaIds: readonly string[],
): ServiceIssueFormAnswers {
  const answers = emptyPhotoAnswers()
  answers.vehicle = row.vehicleKey
  answers.type = row.type
  answers.note = row.note
  photoMediaIds.forEach((mediaId, index) => {
    const key = `photo_${index + 1}` as keyof ServiceIssueFormAnswers
    if (key.startsWith('photo_')) answers[key] = mediaId
  })
  return answers
}

function closedTicketFromRow(input: {
  row: ServiceIssueRowKey & { requesterUserId: string }
  files: readonly ServiceIssueExportFile[]
  mediaIdsByPath: Readonly<Record<string, string>>
}): ImportedServiceIssueTicket {
  const photoMediaIds = photoMediaIdsForIssue({
    sourceKey: input.row.sourceKey,
    files: input.files,
    mediaIdsByPath: input.mediaIdsByPath,
  })
  const requesterUserId = input.row.requesterUserId
  return {
    sourceKey: input.row.sourceKey,
    kindKey: SERVICE_ISSUE_KIND_KEY,
    status: SERVICE_ISSUE_CLOSED_STATUS,
    vehicleKey: input.row.vehicleKey,
    type: input.row.type,
    note: input.row.note,
    comparerStatus: input.row.status,
    requesterUserId,
    openedByUserId: requesterUserId,
    subjectKind: 'vehicle',
    subjectId: input.row.vehicleKey,
    subjectLabel: input.row.vehicleKey,
    title: 'Vehicle fault',
    formDefinitionId: SERVICE_ISSUE_FORM_ID,
    formAnswers: formAnswersFor(input.row, photoMediaIds),
    photoMediaIds,
  }
}

function comparerTicketsFromImported(
  tickets: readonly ImportedServiceIssueTicket[],
): ServiceIssueRowKey[] {
  return tickets.map((ticket) => ({
    sourceKey: ticket.sourceKey,
    vehicleKey: ticket.vehicleKey,
    type: ticket.type,
    note: ticket.note,
    status: ticket.comparerStatus,
  }))
}

/**
 * Import service-issue rows as closed vehicle_fault tickets.
 * Refused when there is no real export, or when reconcile has not passed.
 * A replay of the same sourceKey does not insert a second ticket.
 */
export function importServiceIssueExport(input: {
  exportRows: readonly (ServiceIssueExportRow | ServiceIssueRowKey)[]
  files?: readonly ServiceIssueExportFile[]
  tickets: ImportedServiceIssueTicket[]
  reconcile?: ServiceIssueReconcileResult
  mediaIdsByPath?: Readonly<Record<string, string>>
}): ServiceIssueImportResult {
  if (input.exportRows.length === 0) {
    return importRefusal('Service-issue export is missing.')
  }

  const normalized = normalizeServiceIssueExportRows(input.exportRows)
  const comparerExport = normalized.map(
    ({ requesterUserId: _requesterUserId, ...row }) => row,
  )
  const existingComparer = comparerTicketsFromImported(input.tickets)
  const reconcile =
    input.reconcile ??
    reconcileServiceIssue({
      exportRows: comparerExport,
      tickets: existingComparer.length > 0 ? existingComparer : comparerExport,
    })

  if (!supportReconcilePassed(reconcile) || !serviceIssueReconcilePassed(reconcile)) {
    return importRefusal('Service-issue reconcile has not passed.')
  }

  const files = input.files ?? []
  const mediaIdsByPath = input.mediaIdsByPath ?? {}
  const seen = new Set(input.tickets.map((ticket) => ticket.sourceKey))
  let inserted = 0
  let skipped = 0

  for (const row of normalized) {
    if (seen.has(row.sourceKey)) {
      skipped += 1
      continue
    }
    input.tickets.push(
      closedTicketFromRow({
        row,
        files,
        mediaIdsByPath,
      }),
    )
    seen.add(row.sourceKey)
    inserted += 1
  }

  return {
    ok: true,
    wrote: inserted > 0,
    inserted,
    skipped,
    systemOfRecord: 'starforge',
  }
}
