/**
 * Pure helpers for updating a user's latest form submission in place.
 * Store calls these; unit tests hit this module without a database.
 */

import type { FormSubmissionForUser } from './submission-lookup'
import type { FormSubmissionPayload } from './types'

/** Payload key that holds prior Media ids for a file field. */
export function formFileFieldHistoryKey(fieldName: string): string {
  return `${fieldName}__history`
}

function isBlankMediaId(value: FormSubmissionPayload[string] | undefined): boolean {
  if (value === undefined || value === null) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) return value.length === 0 || value.every((item) => !String(item ?? '').trim())
  return false
}

function asMediaIdString(value: FormSubmissionPayload[string]): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) {
    const first = value.find((item) => String(item ?? '').trim())
    return first == null ? '' : String(first).trim()
  }
  return ''
}

function readHistoryList(
  payload: FormSubmissionPayload,
  historyKey: string,
): string[] {
  const raw = payload[historyKey]
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item ?? '').trim()).filter(Boolean)
  }
  if (typeof raw === 'string' && raw.trim()) return [raw.trim()]
  return []
}

/**
 * Merge an incoming payload onto the current submission payload.
 * File fields (by definition name): empty/omitted keeps the current Media id;
 * a new Media id replaces and appends the previous id onto `${name}__history`.
 * Non-file keys follow the incoming payload when present.
 */
export function mergeFormSubmissionUpdatePayload(
  current: FormSubmissionPayload,
  incoming: FormSubmissionPayload,
  fileFieldNames: readonly string[],
): FormSubmissionPayload {
  const fileNames = new Set(
    fileFieldNames.map((name) => String(name ?? '').trim()).filter(Boolean),
  )
  const historyKeys = new Set(
    [...fileNames].map((name) => formFileFieldHistoryKey(name)),
  )

  const out: FormSubmissionPayload = { ...current }

  for (const [key, value] of Object.entries(incoming)) {
    if (fileNames.has(key) || historyKeys.has(key)) continue
    out[key] = value
  }

  for (const name of fileNames) {
    const historyKey = formFileFieldHistoryKey(name)
    if (!(name in incoming) || isBlankMediaId(incoming[name])) {
      // Keep current Media id and history.
      continue
    }

    const nextId = asMediaIdString(incoming[name]!)
    if (!nextId) continue

    const prevId = asMediaIdString(current[name] ?? '')
    if (prevId && prevId !== nextId) {
      const history = readHistoryList(out, historyKey)
      history.push(prevId)
      out[historyKey] = history
    }
    out[name] = nextId
  }

  return out
}

export type FormSubmissionUpdatePlan = {
  id: string
  userId: string
  definitionId: string
  payload: FormSubmissionPayload
}

/**
 * Decide an in-place update of the latest submission for `userId` + `definitionId`.
 * Empty user, unknown definition, no latest row, or a latest row owned by someone
 * else → null (caller writes nothing). Does not insert. Same submission id.
 */
export function planLatestFormSubmissionUpdate(input: {
  userId: string
  definitionId: string
  /** True when Forms load found a real definition row (not a fallback). */
  definitionFound: boolean
  fileFieldNames: readonly string[]
  latest: FormSubmissionForUser | null
  incoming: FormSubmissionPayload
}): FormSubmissionUpdatePlan | null {
  const uid = String(input.userId ?? '').trim()
  const defId = String(input.definitionId ?? '').trim()
  if (!uid || !defId) return null
  if (!input.definitionFound) return null

  const latest = input.latest
  if (!latest) return null
  if (latest.userId !== uid) return null
  if (latest.definitionId !== defId) return null

  return {
    id: latest.id,
    userId: latest.userId,
    definitionId: latest.definitionId,
    payload: mergeFormSubmissionUpdatePayload(
      latest.payload,
      input.incoming,
      input.fileFieldNames,
    ),
  }
}
