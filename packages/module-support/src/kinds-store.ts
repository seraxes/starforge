/**
 * Support kind catalog store (S2+).
 * Delete passes the real ticket count from sf_support_tickets.
 * Answers stay in Forms; this pack stores definition id only.
 */

import 'server-only'

import { asc, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'
import { ensureFormDefinitionSeed } from '@/modules/forms/api.server'

import {
  buildSupportKindFormDocument,
  supportKindFormSeedById,
} from './kind-forms'
import {
  isSupportWhoMayOpen,
  planDeleteKind,
  validateKindFields,
  type KindFieldInput,
  type SupportStatusLabels,
  type SupportWhoMayOpen,
} from './kind-rules'
import { planSupportKindSeed } from './kinds-seed'
import { sfSupportKinds } from '@/modules/support/schema'
import type { SupportKindRecord } from './types'

function newId(): string {
  return `skind_${randomUUID().replace(/-/g, '')}`
}

function mapKind(row: typeof sfSupportKinds.$inferSelect): SupportKindRecord {
  const who: SupportWhoMayOpen = isSupportWhoMayOpen(row.whoMayOpen)
    ? row.whoMayOpen
    : 'both'
  const statusLabels: SupportStatusLabels = {
    new: (row.statusLabelNew ?? '').trim() || 'New',
    in_progress: (row.statusLabelInProgress ?? '').trim() || 'In progress',
    waiting: (row.statusLabelWaiting ?? '').trim() || 'Waiting',
    done: (row.statusLabelDone ?? '').trim() || 'Done',
    rejected: (row.statusLabelRejected ?? '').trim() || 'Rejected',
  }
  return {
    id: row.id,
    key: (row.key ?? '').trim(),
    label: (row.label ?? '').trim(),
    enabled: row.enabled !== false,
    formDefinitionId: (row.formDefinitionId ?? '').trim(),
    whoMayOpen: who,
    dueHours:
      typeof row.dueHours === 'number' && Number.isFinite(row.dueHours)
        ? Math.max(0, Math.floor(row.dueHours))
        : 24,
    statusLabels,
    templateReceivedId: (row.templateReceivedId ?? '').trim(),
    templateAnsweredId: (row.templateAnsweredId ?? '').trim(),
    templateClosedId: (row.templateClosedId ?? '').trim(),
    sortOrder:
      typeof row.sortOrder === 'number' && Number.isFinite(row.sortOrder)
        ? Math.floor(row.sortOrder)
        : 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function listKindsInStore(): Promise<SupportKindRecord[]> {
  const rows = await db
    .select()
    .from(sfSupportKinds)
    .orderBy(asc(sfSupportKinds.sortOrder), asc(sfSupportKinds.label))
  return rows.map(mapKind)
}

export async function getKindById(kindId: string): Promise<SupportKindRecord | null> {
  const id = kindId.trim()
  if (!id) return null
  const rows = await db.select().from(sfSupportKinds).where(eq(sfSupportKinds.id, id)).limit(1)
  const row = rows[0]
  return row ? mapKind(row) : null
}

export async function getKindByKey(key: string): Promise<SupportKindRecord | null> {
  const normalized = key.trim()
  if (!normalized) return null
  const rows = await db
    .select()
    .from(sfSupportKinds)
    .where(eq(sfSupportKinds.key, normalized))
    .limit(1)
  const row = rows[0]
  return row ? mapKind(row) : null
}

async function countTicketsForKey(key: string): Promise<number> {
  const { countTicketsForKindKey } = await import('./tickets-store')
  return countTicketsForKindKey(key)
}

async function ensureKindFormDefinition(formDefinitionId: string): Promise<string> {
  const id = formDefinitionId.trim()
  if (!id) return ''
  const seed = supportKindFormSeedById(id)
  if (!seed) return id
  const document = buildSupportKindFormDocument(seed.title, seed.fields)
  await ensureFormDefinitionSeed({
    id: seed.id,
    document,
    label: seed.title,
  })
  return seed.id
}

/**
 * Ensure PrimeOne kinds exist. Idempotent by key.
 * Missing keys insert a kind and its Forms definition when that id is missing.
 * Existing kind rows keep label, enabled, form id, who-may-open, due hours,
 * status labels, and template ids. Re-seed does not re-enable a deactivated kind.
 */
export async function ensureSeededKinds(): Promise<SupportKindRecord[]> {
  const existing = await listKindsInStore()
  const plan = planSupportKindSeed(existing.map((row) => row.key))
  const now = new Date()

  for (const seed of plan.inserts) {
    const formId = await ensureKindFormDefinition(seed.formDefinitionId)
    await db.insert(sfSupportKinds).values({
      id: seed.id,
      key: seed.key,
      label: seed.label,
      enabled: true,
      formDefinitionId: formId,
      whoMayOpen: seed.whoMayOpen,
      dueHours: seed.dueHours,
      statusLabelNew: seed.statusLabels.new,
      statusLabelInProgress: seed.statusLabels.in_progress,
      statusLabelWaiting: seed.statusLabels.waiting,
      statusLabelDone: seed.statusLabels.done,
      statusLabelRejected: seed.statusLabels.rejected,
      templateReceivedId: '',
      templateAnsweredId: '',
      templateClosedId: '',
      sortOrder: seed.sortOrder,
      createdAt: now,
      updatedAt: now,
    })
  }

  return listKindsInStore()
}

export type KindMutationResult =
  | { ok: true; kind: SupportKindRecord }
  | { ok: false; error: string }

export async function createKind(input: KindFieldInput): Promise<KindMutationResult> {
  const existing = await listKindsInStore()
  const nextSort = existing.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1
  const parsed = validateKindFields(
    {
      ...input,
      sortOrder:
        input.sortOrder !== undefined && input.sortOrder !== '' ? input.sortOrder : nextSort,
    },
    undefined,
    existing.map((row) => row.key),
  )
  if (!parsed.ok) return parsed

  const clash = await getKindByKey(parsed.values.key)
  if (clash) {
    return { ok: false, error: `Kind key “${parsed.values.key}” is already in use.` }
  }

  let formDefinitionId = parsed.values.formDefinitionId
  if (formDefinitionId) {
    formDefinitionId = await ensureKindFormDefinition(formDefinitionId)
  }

  const id = newId()
  const now = new Date()
  await db.insert(sfSupportKinds).values({
    id,
    key: parsed.values.key,
    label: parsed.values.label,
    enabled: parsed.values.enabled,
    formDefinitionId,
    whoMayOpen: parsed.values.whoMayOpen,
    dueHours: parsed.values.dueHours,
    statusLabelNew: parsed.values.statusLabels.new,
    statusLabelInProgress: parsed.values.statusLabels.in_progress,
    statusLabelWaiting: parsed.values.statusLabels.waiting,
    statusLabelDone: parsed.values.statusLabels.done,
    statusLabelRejected: parsed.values.statusLabels.rejected,
    templateReceivedId: parsed.values.templateReceivedId,
    templateAnsweredId: parsed.values.templateAnsweredId,
    templateClosedId: parsed.values.templateClosedId,
    sortOrder: parsed.values.sortOrder,
    createdAt: now,
    updatedAt: now,
  })

  const saved = await getKindById(id)
  if (!saved) return { ok: false, error: 'Failed to create kind.' }
  return { ok: true, kind: saved }
}

export async function updateKind(
  kindId: string,
  input: KindFieldInput,
): Promise<KindMutationResult> {
  const id = kindId.trim()
  if (!id) return { ok: false, error: 'Missing kind id.' }
  const existing = await getKindById(id)
  if (!existing) return { ok: false, error: 'Kind not found.' }

  const parsed = validateKindFields({ ...input, key: existing.key }, existing, [])
  if (!parsed.ok) return parsed

  await db
    .update(sfSupportKinds)
    .set({
      label: parsed.values.label,
      enabled: parsed.values.enabled,
      formDefinitionId: parsed.values.formDefinitionId,
      whoMayOpen: parsed.values.whoMayOpen,
      dueHours: parsed.values.dueHours,
      statusLabelNew: parsed.values.statusLabels.new,
      statusLabelInProgress: parsed.values.statusLabels.in_progress,
      statusLabelWaiting: parsed.values.statusLabels.waiting,
      statusLabelDone: parsed.values.statusLabels.done,
      statusLabelRejected: parsed.values.statusLabels.rejected,
      templateReceivedId: parsed.values.templateReceivedId,
      templateAnsweredId: parsed.values.templateAnsweredId,
      templateClosedId: parsed.values.templateClosedId,
      sortOrder: parsed.values.sortOrder,
      updatedAt: new Date(),
    })
    .where(eq(sfSupportKinds.id, id))

  const saved = await getKindById(id)
  if (!saved) return { ok: false, error: 'Failed to save kind.' }
  return { ok: true, kind: saved }
}

export async function setKindEnabled(
  kindId: string,
  enabled: boolean,
): Promise<KindMutationResult> {
  const id = kindId.trim()
  if (!id) return { ok: false, error: 'Missing kind id.' }
  const existing = await getKindById(id)
  if (!existing) return { ok: false, error: 'Kind not found.' }

  await db
    .update(sfSupportKinds)
    .set({ enabled, updatedAt: new Date() })
    .where(eq(sfSupportKinds.id, id))

  const saved = await getKindById(id)
  if (!saved) return { ok: false, error: 'Failed to update kind.' }
  return { ok: true, kind: saved }
}

/**
 * Patch only Email Manager template ids on a kind (S5 starter bind).
 * Does not rewrite label, who-may-open, due hours, or status labels.
 */
export async function patchKindTemplateIds(
  kindId: string,
  templates: {
    templateReceivedId: string
    templateAnsweredId: string
    templateClosedId: string
  },
): Promise<KindMutationResult> {
  const id = kindId.trim()
  if (!id) return { ok: false, error: 'Missing kind id.' }
  const existing = await getKindById(id)
  if (!existing) return { ok: false, error: 'Kind not found.' }

  await db
    .update(sfSupportKinds)
    .set({
      templateReceivedId: String(templates.templateReceivedId ?? '').trim(),
      templateAnsweredId: String(templates.templateAnsweredId ?? '').trim(),
      templateClosedId: String(templates.templateClosedId ?? '').trim(),
      updatedAt: new Date(),
    })
    .where(eq(sfSupportKinds.id, id))

  const saved = await getKindById(id)
  if (!saved) return { ok: false, error: 'Failed to save kind templates.' }
  return { ok: true, kind: saved }
}

export async function deleteKind(
  kindId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const id = kindId.trim()
  if (!id) return { ok: false, error: 'Missing kind id.' }
  const existing = await getKindById(id)
  if (!existing) return { ok: false, error: 'Kind not found.' }

  const ticketCount = await countTicketsForKey(existing.key)
  const planned = planDeleteKind({ ticketCount })
  if (!planned.ok) return { ok: false, error: planned.error }

  await db.delete(sfSupportKinds).where(eq(sfSupportKinds.id, id))
  return { ok: true }
}
