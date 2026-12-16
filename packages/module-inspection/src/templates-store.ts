/**
 * Inspection template + item store (I2).
 * Delete with runCount zero removes the template and its items in one
 * transaction, or neither. Callers pass the real run count from I3.
 */

import 'server-only'

import { asc, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'

import { sfInspectionItems, sfInspectionTemplates } from '@/modules/inspection/schema'
import {
  isInspectionItemResponse,
  planDeleteTemplate,
  validateItemFields,
  validateTemplateFields,
  type ItemFieldInput,
  type TemplateFieldInput,
} from './template-rules'
import type {
  InspectionItemRecord,
  InspectionItemResponse,
  InspectionTemplateRecord,
} from './types'

function newTemplateId(): string {
  return `itpl_${randomUUID().replace(/-/g, '')}`
}

function newItemId(): string {
  return `iitem_${randomUUID().replace(/-/g, '')}`
}

function mapTemplate(
  row: typeof sfInspectionTemplates.$inferSelect,
): InspectionTemplateRecord {
  return {
    id: row.id,
    key: (row.key ?? '').trim(),
    label: (row.label ?? '').trim(),
    subjectKind: (row.subjectKind ?? '').trim(),
    enabled: row.enabled !== false,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapItem(row: typeof sfInspectionItems.$inferSelect): InspectionItemRecord {
  const response: InspectionItemResponse = isInspectionItemResponse(row.response)
    ? row.response
    : 'pass_fail'
  return {
    id: row.id,
    templateId: (row.templateId ?? '').trim(),
    sortOrder: Number.isFinite(row.sortOrder) ? Math.floor(row.sortOrder) : 0,
    label: (row.label ?? '').trim(),
    response,
    required: row.required !== false,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function listTemplatesInStore(): Promise<InspectionTemplateRecord[]> {
  const rows = await db
    .select()
    .from(sfInspectionTemplates)
    .orderBy(asc(sfInspectionTemplates.label), asc(sfInspectionTemplates.key))
  return rows.map(mapTemplate)
}

export async function getTemplateById(
  templateId: string,
): Promise<InspectionTemplateRecord | null> {
  const id = templateId.trim()
  if (!id) return null
  const rows = await db
    .select()
    .from(sfInspectionTemplates)
    .where(eq(sfInspectionTemplates.id, id))
    .limit(1)
  const row = rows[0]
  return row ? mapTemplate(row) : null
}

export async function getTemplateByKey(
  key: string,
): Promise<InspectionTemplateRecord | null> {
  const normalized = key.trim()
  if (!normalized) return null
  const rows = await db
    .select()
    .from(sfInspectionTemplates)
    .where(eq(sfInspectionTemplates.key, normalized))
    .limit(1)
  const row = rows[0]
  return row ? mapTemplate(row) : null
}

export async function listItemsForTemplate(
  templateId: string,
): Promise<InspectionItemRecord[]> {
  const id = templateId.trim()
  if (!id) return []
  const rows = await db
    .select()
    .from(sfInspectionItems)
    .where(eq(sfInspectionItems.templateId, id))
    .orderBy(asc(sfInspectionItems.sortOrder), asc(sfInspectionItems.label))
  return rows.map(mapItem)
}

export async function getItemById(itemId: string): Promise<InspectionItemRecord | null> {
  const id = itemId.trim()
  if (!id) return null
  const rows = await db
    .select()
    .from(sfInspectionItems)
    .where(eq(sfInspectionItems.id, id))
    .limit(1)
  const row = rows[0]
  return row ? mapItem(row) : null
}

export type TemplateMutationResult =
  | { ok: true; template: InspectionTemplateRecord }
  | { ok: false; error: string }

export type ItemMutationResult =
  | { ok: true; item: InspectionItemRecord }
  | { ok: false; error: string }

export async function createTemplate(
  input: TemplateFieldInput,
): Promise<TemplateMutationResult> {
  const existing = await listTemplatesInStore()
  const parsed = validateTemplateFields(
    input,
    undefined,
    existing.map((row) => row.key),
  )
  if (!parsed.ok) return parsed

  const clash = await getTemplateByKey(parsed.values.key)
  if (clash) {
    return { ok: false, error: `Template key “${parsed.values.key}” is already in use.` }
  }

  const id = newTemplateId()
  const now = new Date()
  await db.insert(sfInspectionTemplates).values({
    id,
    key: parsed.values.key,
    label: parsed.values.label,
    subjectKind: parsed.values.subjectKind,
    enabled: parsed.values.enabled,
    createdAt: now,
    updatedAt: now,
  })

  const saved = await getTemplateById(id)
  if (!saved) return { ok: false, error: 'Failed to create template.' }
  return { ok: true, template: saved }
}

export async function updateTemplate(
  templateId: string,
  input: TemplateFieldInput,
): Promise<TemplateMutationResult> {
  const id = templateId.trim()
  if (!id) return { ok: false, error: 'Missing template id.' }
  const existing = await getTemplateById(id)
  if (!existing) return { ok: false, error: 'Template not found.' }

  const parsed = validateTemplateFields({ ...input, key: existing.key }, existing, [])
  if (!parsed.ok) return parsed

  await db
    .update(sfInspectionTemplates)
    .set({
      label: parsed.values.label,
      subjectKind: parsed.values.subjectKind,
      enabled: parsed.values.enabled,
      updatedAt: new Date(),
    })
    .where(eq(sfInspectionTemplates.id, id))

  const saved = await getTemplateById(id)
  if (!saved) return { ok: false, error: 'Failed to save template.' }
  return { ok: true, template: saved }
}

export async function setTemplateEnabled(
  templateId: string,
  enabled: boolean,
): Promise<TemplateMutationResult> {
  const id = templateId.trim()
  if (!id) return { ok: false, error: 'Missing template id.' }
  const existing = await getTemplateById(id)
  if (!existing) return { ok: false, error: 'Template not found.' }

  await db
    .update(sfInspectionTemplates)
    .set({ enabled, updatedAt: new Date() })
    .where(eq(sfInspectionTemplates.id, id))

  const saved = await getTemplateById(id)
  if (!saved) return { ok: false, error: 'Failed to update template.' }
  return { ok: true, template: saved }
}

/**
 * Delete when runCount is zero. Removes template + items together, or neither.
 * Callers pass the real run count (I3). A count above zero is refused.
 */
export async function deleteTemplate(
  templateId: string,
  runCount = 0,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const id = templateId.trim()
  if (!id) return { ok: false, error: 'Missing template id.' }
  const existing = await getTemplateById(id)
  if (!existing) return { ok: false, error: 'Template not found.' }

  const planned = planDeleteTemplate({ runCount })
  if (!planned.ok) return { ok: false, error: planned.error }

  await db.transaction(async (tx) => {
    await tx.delete(sfInspectionItems).where(eq(sfInspectionItems.templateId, id))
    await tx.delete(sfInspectionTemplates).where(eq(sfInspectionTemplates.id, id))
  })
  return { ok: true }
}

export async function createItem(input: ItemFieldInput): Promise<ItemMutationResult> {
  const parsed = validateItemFields(input)
  if (!parsed.ok) return parsed

  const template = await getTemplateById(parsed.values.templateId)
  if (!template) return { ok: false, error: 'Template not found.' }

  const id = newItemId()
  const now = new Date()
  await db.insert(sfInspectionItems).values({
    id,
    templateId: parsed.values.templateId,
    sortOrder: parsed.values.sortOrder,
    label: parsed.values.label,
    response: parsed.values.response,
    required: parsed.values.required,
    createdAt: now,
    updatedAt: now,
  })

  const saved = await getItemById(id)
  if (!saved) return { ok: false, error: 'Failed to create item.' }
  return { ok: true, item: saved }
}

export async function updateItem(
  itemId: string,
  input: ItemFieldInput,
): Promise<ItemMutationResult> {
  const id = itemId.trim()
  if (!id) return { ok: false, error: 'Missing item id.' }
  const existing = await getItemById(id)
  if (!existing) return { ok: false, error: 'Item not found.' }

  const parsed = validateItemFields(
    { ...input, templateId: existing.templateId },
    existing,
  )
  if (!parsed.ok) return parsed

  await db
    .update(sfInspectionItems)
    .set({
      sortOrder: parsed.values.sortOrder,
      label: parsed.values.label,
      response: parsed.values.response,
      required: parsed.values.required,
      updatedAt: new Date(),
    })
    .where(eq(sfInspectionItems.id, id))

  const saved = await getItemById(id)
  if (!saved) return { ok: false, error: 'Failed to save item.' }
  return { ok: true, item: saved }
}

export async function deleteItem(
  itemId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const id = itemId.trim()
  if (!id) return { ok: false, error: 'Missing item id.' }
  const existing = await getItemById(id)
  if (!existing) return { ok: false, error: 'Item not found.' }

  await db.delete(sfInspectionItems).where(eq(sfInspectionItems.id, id))
  return { ok: true }
}
