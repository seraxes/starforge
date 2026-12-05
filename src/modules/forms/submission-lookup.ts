/**
 * Pure helpers for looking up a user's form submissions.
 * Store calls these; unit tests hit this module without a database.
 */

import type { FormSubmissionPayload } from './types'

/** Public shape returned by `listLatestFormSubmissionForUser`. */
export type FormSubmissionForUser = {
  id: string
  userId: string
  definitionId: string
  payload: FormSubmissionPayload
  createdAt: Date
}

/** Minimal row shape the lookup helper needs. */
export type FormSubmissionLookupRow = {
  id: string
  userId: string | null
  definitionId: string | null
  payload: FormSubmissionPayload
  createdAt: Date
}

/**
 * Pick the newest submission for `userId` + `definitionId`.
 * Empty user, empty definition, or no matching row → null.
 * Another user's row for the same definition is ignored.
 */
export function pickLatestFormSubmissionForUser(
  userId: string,
  definitionId: string,
  rows: FormSubmissionLookupRow[],
): FormSubmissionForUser | null {
  const uid = String(userId ?? '').trim()
  const defId = String(definitionId ?? '').trim()
  if (!uid || !defId) return null

  let newest: FormSubmissionLookupRow | null = null
  for (const row of rows) {
    if (row.userId !== uid) continue
    if (row.definitionId !== defId) continue
    if (!newest || row.createdAt.getTime() > newest.createdAt.getTime()) {
      newest = row
    }
  }
  if (!newest || newest.userId == null || newest.definitionId == null) return null

  return {
    id: newest.id,
    userId: newest.userId,
    definitionId: newest.definitionId,
    payload: newest.payload,
    createdAt: newest.createdAt,
  }
}

/**
 * Return the submission only when its user id matches.
 * Empty ids, missing row, or another user's row → null.
 */
export function pickFormSubmissionForUser(
  userId: string,
  submissionId: string,
  row: FormSubmissionLookupRow | null | undefined,
): FormSubmissionForUser | null {
  const uid = String(userId ?? '').trim()
  const sid = String(submissionId ?? '').trim()
  if (!uid || !sid || !row) return null
  if (String(row.id ?? '').trim() !== sid) return null
  if (row.userId == null || String(row.userId).trim() !== uid) return null
  if (row.definitionId == null) return null

  return {
    id: row.id,
    userId: row.userId,
    definitionId: row.definitionId,
    payload: row.payload,
    createdAt: row.createdAt,
  }
}
