/**
 * Forms module server door.
 *
 * Definition load/save, submission helpers (latest + by id for owner), and
 * programmatic submit. Client / `'use client'` code must use
 * `@/modules/forms/api` for pure helpers only — never this file (server-only).
 */

import 'server-only'

import {
  createFormDefinition,
  ensureDefaultContactFormSeeded,
  ensureFormDefinitionSeed,
  listFormDefinitions,
  loadFormDefinition,
  saveFormDefinitionDocument,
} from './definitions-store'
import {
  createFormSubmission,
  getFormSubmission,
  listLatestFormSubmissionForUser,
  updateLatestFormSubmissionForUser,
} from './store'
import {
  pickFormSubmissionForUser,
  type FormSubmissionForUser,
} from './submission-lookup'
import type { FormSubmissionPayload, FormSubmitActionState } from './types'

export type { FormDefinitionLoadResult } from './types'
export type { FormSubmissionForUser } from './submission-lookup'

export {
  createFormDefinition,
  ensureFormDefinitionSeed,
  listFormDefinitions,
  loadFormDefinition,
  saveFormDefinitionDocument,
}

export { listLatestFormSubmissionForUser, updateLatestFormSubmissionForUser }

/**
 * Read one submission by id when it belongs to `userId`.
 * Another user, empty ids, or a missing row → null. Does not import callers' stores.
 */
export async function getFormSubmissionForUser(
  userId: string,
  submissionId: string,
): Promise<FormSubmissionForUser | null> {
  const uid = String(userId ?? '').trim()
  const sid = String(submissionId ?? '').trim()
  if (!uid || !sid) return null

  const row = await getFormSubmission(sid)
  if (!row) return null

  return pickFormSubmissionForUser(uid, sid, {
    id: row.id,
    userId: row.userId,
    definitionId: row.definitionId,
    payload: row.payload,
    createdAt: row.createdAt,
  })
}

/**
 * Insert a submission for a known Core user id. Not behind Forms admin.
 * Callers create the user first and pass that id — the client must not
 * supply it. Empty user, empty definition, or unknown definition → null
 * (writes nothing).
 */
export async function createFormSubmissionForUser(
  userId: string,
  definitionId: string,
  payload: FormSubmissionPayload,
) {
  const uid = String(userId ?? '').trim()
  const defId = String(definitionId ?? '').trim()
  if (!uid || !defId) return null

  const loaded = await loadFormDefinition(defId)
  if (loaded.isFallback && loaded.source !== 'database') return null

  return createFormSubmission({
    formKey: defId,
    definitionId: defId,
    definitionVersion: loaded.document.version ?? null,
    fieldsSnapshot: loaded.document.fields,
    userId: uid,
    payload,
  })
}

/** Layout manager catalog. Seeds the contact form, then returns id + label. */
export async function loadLayoutFormCatalog(): Promise<Array<{ id: string; label: string }>> {
  await ensureDefaultContactFormSeeded()
  const defs = await listFormDefinitions()
  return defs.map((form) => ({
    id: form.id,
    label: form.label?.trim() || form.id,
  }))
}

/**
 * Programmatic submit for other packs. Same checks as the Form particle.
 * The particle keeps a direct `./actions` binding for `useActionState`.
 */
export async function submitFormAction(
  prev: FormSubmitActionState,
  formData: FormData,
): Promise<FormSubmitActionState> {
  const { submitFormAction: submit } = await import('./actions')
  return submit(prev, formData)
}
