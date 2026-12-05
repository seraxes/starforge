import 'server-only'

import { and, desc, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'

import { loadFormDefinition } from './definitions-store'
import { sfFormSubmissions } from './schema'
import {
  pickLatestFormSubmissionForUser,
  type FormSubmissionForUser,
} from './submission-lookup'
import { planLatestFormSubmissionUpdate } from './submission-update'

import type { FormSubmissionPayload, FormSubmissionRecord } from './types'

export type { FormSubmissionForUser }

function normalizePayload(raw: unknown): FormSubmissionPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: FormSubmissionPayload = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === undefined) continue
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null) {
      out[k] = v
    } else if (Array.isArray(v)) {
      out[k] = v.map((item) => (item == null ? '' : String(item)))
    } else {
      out[k] = String(v)
    }
  }
  return out
}

function mapRow(row: typeof sfFormSubmissions.$inferSelect): FormSubmissionRecord {
  return {
    id: row.id,
    formKey: row.formKey,
    definitionId: row.definitionId ?? null,
    definitionVersion: row.definitionVersion ?? null,
    fieldsSnapshot: row.fieldsSnapshot ?? null,
    userId: row.userId ?? null,
    layoutId: row.layoutId,
    slotId: row.slotId,
    payload: normalizePayload(row.payload),
    ipAddress: row.ipAddress,
    userAgent: row.userAgent,
    createdAt: row.createdAt,
  }
}

export async function createFormSubmission(input: {
  formKey: string
  definitionId?: string | null
  definitionVersion?: number | null
  fieldsSnapshot?: unknown
  userId?: string | null
  layoutId?: string | null
  slotId?: string | null
  payload: FormSubmissionPayload
  ipAddress?: string | null
  userAgent?: string | null
}): Promise<FormSubmissionRecord> {
  const id = randomUUID()
  const [row] = await db
    .insert(sfFormSubmissions)
    .values({
      id,
      formKey: input.formKey,
      definitionId: input.definitionId ?? null,
      definitionVersion: input.definitionVersion ?? null,
      fieldsSnapshot: input.fieldsSnapshot ?? null,
      userId: input.userId ?? null,
      layoutId: input.layoutId ?? null,
      slotId: input.slotId ?? null,
      payload: input.payload,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    })
    .returning()

  if (!row) {
    throw new Error('Failed to store form submission.')
  }
  return mapRow(row)
}

export async function listFormSubmissions(options?: {
  limit?: number
  formKey?: string
  definitionId?: string
}): Promise<FormSubmissionRecord[]> {
  const limit = Math.min(Math.max(options?.limit ?? 100, 1), 500)

  if (options?.definitionId) {
    const rows = await db
      .select()
      .from(sfFormSubmissions)
      .where(eq(sfFormSubmissions.definitionId, options.definitionId))
      .orderBy(desc(sfFormSubmissions.createdAt))
      .limit(limit)
    return rows.map(mapRow)
  }

  if (options?.formKey) {
    const rows = await db
      .select()
      .from(sfFormSubmissions)
      .where(eq(sfFormSubmissions.formKey, options.formKey))
      .orderBy(desc(sfFormSubmissions.createdAt))
      .limit(limit)
    return rows.map(mapRow)
  }

  const rows = await db
    .select()
    .from(sfFormSubmissions)
    .orderBy(desc(sfFormSubmissions.createdAt))
    .limit(limit)
  return rows.map(mapRow)
}

/**
 * Newest submission for one user + definition. Not admin-gated — callers
 * enforce who may read. Empty ids or no row → null.
 */
export async function listLatestFormSubmissionForUser(
  userId: string,
  definitionId: string,
): Promise<FormSubmissionForUser | null> {
  const uid = String(userId ?? '').trim()
  const defId = String(definitionId ?? '').trim()
  if (!uid || !defId) return null

  const rows = await db
    .select({
      id: sfFormSubmissions.id,
      userId: sfFormSubmissions.userId,
      definitionId: sfFormSubmissions.definitionId,
      payload: sfFormSubmissions.payload,
      createdAt: sfFormSubmissions.createdAt,
    })
    .from(sfFormSubmissions)
    .where(
      and(
        eq(sfFormSubmissions.userId, uid),
        eq(sfFormSubmissions.definitionId, defId),
      ),
    )
    .orderBy(desc(sfFormSubmissions.createdAt))
    .limit(1)

  return pickLatestFormSubmissionForUser(
    uid,
    defId,
    rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      definitionId: row.definitionId,
      payload: normalizePayload(row.payload),
      createdAt: row.createdAt,
    })),
  )
}

/**
 * Update the newest submission for one user + definition in place.
 * Not admin-gated — callers enforce who may edit. Empty user, unknown
 * definition, or no latest row → null (writes nothing). Does not insert.
 * File fields keep the prior Media id on `${name}__history` when replaced.
 */
export async function updateLatestFormSubmissionForUser(
  userId: string,
  definitionId: string,
  payload: FormSubmissionPayload,
): Promise<FormSubmissionForUser | null> {
  const uid = String(userId ?? '').trim()
  const defId = String(definitionId ?? '').trim()
  if (!uid || !defId) return null

  const definition = await loadFormDefinition(defId)
  const definitionFound = definition.source === 'database' && definition.id === defId
  const fileFieldNames = definition.document.fields
    .filter((field) => field.type === 'file')
    .map((field) => field.name)

  const latest = await listLatestFormSubmissionForUser(uid, defId)
  const plan = planLatestFormSubmissionUpdate({
    userId: uid,
    definitionId: defId,
    definitionFound,
    fileFieldNames,
    latest,
    incoming: normalizePayload(payload),
  })
  if (!plan) return null

  const [row] = await db
    .update(sfFormSubmissions)
    .set({ payload: plan.payload })
    .where(
      and(
        eq(sfFormSubmissions.id, plan.id),
        eq(sfFormSubmissions.userId, uid),
        eq(sfFormSubmissions.definitionId, defId),
      ),
    )
    .returning({
      id: sfFormSubmissions.id,
      userId: sfFormSubmissions.userId,
      definitionId: sfFormSubmissions.definitionId,
      payload: sfFormSubmissions.payload,
      createdAt: sfFormSubmissions.createdAt,
    })

  if (!row || row.userId == null || row.definitionId == null) return null

  return {
    id: row.id,
    userId: row.userId,
    definitionId: row.definitionId,
    payload: normalizePayload(row.payload),
    createdAt: row.createdAt,
  }
}

export async function countFormSubmissions(): Promise<number> {
  const rows = await db.select({ id: sfFormSubmissions.id }).from(sfFormSubmissions)
  return rows.length
}

export async function getFormSubmission(
  id: string,
): Promise<FormSubmissionRecord | null> {
  const trimmed = id.trim()
  if (!trimmed) return null
  const [row] = await db
    .select()
    .from(sfFormSubmissions)
    .where(eq(sfFormSubmissions.id, trimmed))
    .limit(1)
  return row ? mapRow(row) : null
}

export async function deleteFormSubmission(id: string): Promise<boolean> {
  const trimmed = id.trim()
  if (!trimmed) return false
  const deleted = await db
    .delete(sfFormSubmissions)
    .where(eq(sfFormSubmissions.id, trimmed))
    .returning({ id: sfFormSubmissions.id })
  return deleted.length > 0
}

export async function deleteFormSubmissions(ids: string[]): Promise<number> {
  let count = 0
  for (const id of ids) {
    if (await deleteFormSubmission(id)) count += 1
  }
  return count
}
