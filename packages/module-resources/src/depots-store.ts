/**
 * Resources depot-key catalog store (R1).
 * Catalog only while Fleet is off — do not copy Fleet station columns.
 */

import 'server-only'

import { asc, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'

import { validateDepotFields, type DepotFieldInput } from './depot-rules'
import { sfResourcesDepots } from '@/modules/resources/schema'
import type { ResourceDepotRecord } from './types'

function newId(): string {
  return `rdepot_${randomUUID().replace(/-/g, '')}`
}

function mapDepot(row: typeof sfResourcesDepots.$inferSelect): ResourceDepotRecord {
  return {
    id: row.id,
    key: (row.key ?? '').trim(),
    label: (row.label ?? '').trim(),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function listDepotsInStore(): Promise<ResourceDepotRecord[]> {
  const rows = await db
    .select()
    .from(sfResourcesDepots)
    .orderBy(asc(sfResourcesDepots.label), asc(sfResourcesDepots.key))
  return rows.map(mapDepot)
}

export async function getDepotById(depotId: string): Promise<ResourceDepotRecord | null> {
  const id = depotId.trim()
  if (!id) return null
  const rows = await db
    .select()
    .from(sfResourcesDepots)
    .where(eq(sfResourcesDepots.id, id))
    .limit(1)
  const row = rows[0]
  return row ? mapDepot(row) : null
}

export async function getDepotByKey(key: string): Promise<ResourceDepotRecord | null> {
  const normalized = key.trim()
  if (!normalized) return null
  const rows = await db
    .select()
    .from(sfResourcesDepots)
    .where(eq(sfResourcesDepots.key, normalized))
    .limit(1)
  const row = rows[0]
  return row ? mapDepot(row) : null
}

export type DepotMutationResult =
  | { ok: true; depot: ResourceDepotRecord }
  | { ok: false; error: string }

export async function createDepot(input: DepotFieldInput): Promise<DepotMutationResult> {
  const existing = await listDepotsInStore()
  const parsed = validateDepotFields(
    input,
    undefined,
    existing.map((row) => row.key),
  )
  if (!parsed.ok) return parsed

  const clash = await getDepotByKey(parsed.values.key)
  if (clash) {
    return { ok: false, error: `Depot key “${parsed.values.key}” is already in use.` }
  }

  const id = newId()
  const now = new Date()
  await db.insert(sfResourcesDepots).values({
    id,
    key: parsed.values.key,
    label: parsed.values.label,
    createdAt: now,
    updatedAt: now,
  })

  const saved = await getDepotById(id)
  if (!saved) return { ok: false, error: 'Failed to create depot.' }
  return { ok: true, depot: saved }
}

export async function updateDepot(
  depotId: string,
  input: DepotFieldInput,
): Promise<DepotMutationResult> {
  const id = depotId.trim()
  if (!id) return { ok: false, error: 'Missing depot id.' }
  const existing = await getDepotById(id)
  if (!existing) return { ok: false, error: 'Depot not found.' }

  const parsed = validateDepotFields({ ...input, key: existing.key }, existing, [])
  if (!parsed.ok) return parsed

  await db
    .update(sfResourcesDepots)
    .set({
      label: parsed.values.label,
      updatedAt: new Date(),
    })
    .where(eq(sfResourcesDepots.id, id))

  const saved = await getDepotById(id)
  if (!saved) return { ok: false, error: 'Failed to save depot.' }
  return { ok: true, depot: saved }
}

export async function deleteDepot(
  depotId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const id = depotId.trim()
  if (!id) return { ok: false, error: 'Missing depot id.' }
  const existing = await getDepotById(id)
  if (!existing) return { ok: false, error: 'Depot not found.' }

  await db.delete(sfResourcesDepots).where(eq(sfResourcesDepots.id, id))
  return { ok: true }
}
