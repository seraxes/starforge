/**
 * Resources type catalog store (R1).
 * Delete passes the real item count from sf_resources_items.
 */

import 'server-only'

import { asc, eq, sql } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'

import { sfResourcesItems, sfResourcesTypes } from '@/modules/resources/schema'
import {
  isResourceTracking,
  planDeleteType,
  validateTypeFields,
  type TypeFieldInput,
} from './type-rules'
import type { ResourceTracking, ResourceTypeRecord } from './types'

function newId(): string {
  return `rtype_${randomUUID().replace(/-/g, '')}`
}

function mapType(row: typeof sfResourcesTypes.$inferSelect): ResourceTypeRecord {
  const tracking: ResourceTracking = isResourceTracking(row.tracking)
    ? row.tracking
    : 'individual'
  const sizeOptions = Array.isArray(row.sizeOptions)
    ? row.sizeOptions.map((item) => String(item ?? '').trim()).filter(Boolean)
    : []
  return {
    id: row.id,
    key: (row.key ?? '').trim(),
    label: (row.label ?? '').trim(),
    tracking,
    enabled: row.enabled !== false,
    handoverDocumentRequired: row.handoverDocumentRequired === true,
    sizeOptions: tracking === 'counted' ? sizeOptions : [],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function listTypesInStore(): Promise<ResourceTypeRecord[]> {
  const rows = await db
    .select()
    .from(sfResourcesTypes)
    .orderBy(asc(sfResourcesTypes.label), asc(sfResourcesTypes.key))
  return rows.map(mapType)
}

export async function getTypeById(typeId: string): Promise<ResourceTypeRecord | null> {
  const id = typeId.trim()
  if (!id) return null
  const rows = await db
    .select()
    .from(sfResourcesTypes)
    .where(eq(sfResourcesTypes.id, id))
    .limit(1)
  const row = rows[0]
  return row ? mapType(row) : null
}

export async function getTypeByKey(key: string): Promise<ResourceTypeRecord | null> {
  const normalized = key.trim()
  if (!normalized) return null
  const rows = await db
    .select()
    .from(sfResourcesTypes)
    .where(eq(sfResourcesTypes.key, normalized))
    .limit(1)
  const row = rows[0]
  return row ? mapType(row) : null
}

export async function countItemsForTypeId(typeId: string): Promise<number> {
  const id = typeId.trim()
  if (!id) return 0
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(sfResourcesItems)
    .where(eq(sfResourcesItems.typeId, id))
  return Number(rows[0]?.count ?? 0)
}

export type TypeMutationResult =
  | { ok: true; type: ResourceTypeRecord }
  | { ok: false; error: string }

export async function createType(input: TypeFieldInput): Promise<TypeMutationResult> {
  const existing = await listTypesInStore()
  const parsed = validateTypeFields(
    input,
    undefined,
    existing.map((row) => row.key),
  )
  if (!parsed.ok) return parsed

  const clash = await getTypeByKey(parsed.values.key)
  if (clash) {
    return { ok: false, error: `Type key “${parsed.values.key}” is already in use.` }
  }

  const id = newId()
  const now = new Date()
  await db.insert(sfResourcesTypes).values({
    id,
    key: parsed.values.key,
    label: parsed.values.label,
    tracking: parsed.values.tracking,
    enabled: parsed.values.enabled,
    handoverDocumentRequired: parsed.values.handoverDocumentRequired,
    sizeOptions: parsed.values.sizeOptions,
    createdAt: now,
    updatedAt: now,
  })

  const saved = await getTypeById(id)
  if (!saved) return { ok: false, error: 'Failed to create type.' }
  return { ok: true, type: saved }
}

export async function updateType(
  typeId: string,
  input: TypeFieldInput,
): Promise<TypeMutationResult> {
  const id = typeId.trim()
  if (!id) return { ok: false, error: 'Missing type id.' }
  const existing = await getTypeById(id)
  if (!existing) return { ok: false, error: 'Type not found.' }

  const parsed = validateTypeFields({ ...input, key: existing.key }, existing, [])
  if (!parsed.ok) return parsed

  await db
    .update(sfResourcesTypes)
    .set({
      label: parsed.values.label,
      tracking: parsed.values.tracking,
      enabled: parsed.values.enabled,
      handoverDocumentRequired: parsed.values.handoverDocumentRequired,
      sizeOptions: parsed.values.sizeOptions,
      updatedAt: new Date(),
    })
    .where(eq(sfResourcesTypes.id, id))

  const saved = await getTypeById(id)
  if (!saved) return { ok: false, error: 'Failed to save type.' }
  return { ok: true, type: saved }
}

export async function setTypeEnabled(
  typeId: string,
  enabled: boolean,
): Promise<TypeMutationResult> {
  const id = typeId.trim()
  if (!id) return { ok: false, error: 'Missing type id.' }
  const existing = await getTypeById(id)
  if (!existing) return { ok: false, error: 'Type not found.' }

  await db
    .update(sfResourcesTypes)
    .set({ enabled, updatedAt: new Date() })
    .where(eq(sfResourcesTypes.id, id))

  const saved = await getTypeById(id)
  if (!saved) return { ok: false, error: 'Failed to update type.' }
  return { ok: true, type: saved }
}

export async function deleteType(
  typeId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const id = typeId.trim()
  if (!id) return { ok: false, error: 'Missing type id.' }
  const existing = await getTypeById(id)
  if (!existing) return { ok: false, error: 'Type not found.' }

  const itemCount = await countItemsForTypeId(id)
  const planned = planDeleteType({ itemCount })
  if (!planned.ok) return { ok: false, error: planned.error }

  await db.delete(sfResourcesTypes).where(eq(sfResourcesTypes.id, id))
  return { ok: true }
}
