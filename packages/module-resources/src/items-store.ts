/**
 * Resources individual-item store (R1–R3).
 * Create is always in_stock with an empty holder.
 * Issue / return / lost / transfer write movements in one transaction.
 * Issue and transfer render the handover protocol before the holder write.
 */

import 'server-only'

import { and, asc, eq, inArray } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'

import { renderHandoverViaDocuments } from './documents-door'
import {
  attachHandoverIdsToIssueMovements,
  resolveIssueHandoverProtocol,
} from './handover-protocol'
import {
  isResourceHolderKind,
  isResourceItemStatus,
  planCreateItem,
  planUpdateItem,
  type ItemCreateInput,
  type ItemUpdateInput,
} from './item-rules'
import {
  planIssueToUser,
  planMarkLost,
  planReturnFromUser,
  planTransferToUser,
} from './movement-rules'
import { insertMovementsInTx, listMovementsForItem } from './movements-store'
import { sfResourcesItems } from '@/modules/resources/schema'
import { getTypeById } from './types-store'
import type {
  ResourceHolderKind,
  ResourceItemRecord,
  ResourceItemStatus,
  ResourceMovementPlan,
} from './types'

function newId(): string {
  return `ritem_${randomUUID().replace(/-/g, '')}`
}

function mapItem(row: typeof sfResourcesItems.$inferSelect): ResourceItemRecord {
  const status: ResourceItemStatus = isResourceItemStatus(row.status)
    ? row.status
    : 'in_stock'
  const holderRaw = (row.holderKind ?? '').trim()
  const holderKind: ResourceHolderKind = isResourceHolderKind(holderRaw)
    ? holderRaw
    : ''
  return {
    id: row.id,
    typeId: (row.typeId ?? '').trim(),
    label: (row.label ?? '').trim(),
    note: (row.note ?? '').trim(),
    status,
    holderKind,
    holderId: (row.holderId ?? '').trim(),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function listItemsInStore(): Promise<ResourceItemRecord[]> {
  const rows = await db
    .select()
    .from(sfResourcesItems)
    .orderBy(asc(sfResourcesItems.label), asc(sfResourcesItems.id))
  return rows.map(mapItem)
}

export async function getItemById(itemId: string): Promise<ResourceItemRecord | null> {
  const id = itemId.trim()
  if (!id) return null
  const rows = await db
    .select()
    .from(sfResourcesItems)
    .where(eq(sfResourcesItems.id, id))
    .limit(1)
  const row = rows[0]
  return row ? mapItem(row) : null
}

export type ItemMutationResult =
  | { ok: true; item: ResourceItemRecord }
  | { ok: false; error: string }

export async function createItem(input: ItemCreateInput): Promise<ItemMutationResult> {
  const typeId = String(input.typeId ?? '').trim()
  const type = typeId ? await getTypeById(typeId) : null
  const planned = planCreateItem({
    fields: input,
    type: type
      ? { id: type.id, enabled: type.enabled, tracking: type.tracking }
      : null,
  })
  if (!planned.ok) return planned

  const id = newId()
  const now = new Date()
  await db.insert(sfResourcesItems).values({
    id,
    typeId: planned.values.typeId,
    label: planned.values.label,
    note: planned.values.note,
    status: planned.values.status,
    holderKind: planned.values.holderKind,
    holderId: planned.values.holderId,
    createdAt: now,
    updatedAt: now,
  })

  const saved = await getItemById(id)
  if (!saved) return { ok: false, error: 'Failed to create item.' }
  return { ok: true, item: saved }
}

export async function updateItem(
  itemId: string,
  input: ItemUpdateInput,
): Promise<ItemMutationResult> {
  const id = itemId.trim()
  if (!id) return { ok: false, error: 'Missing item id.' }
  const existing = await getItemById(id)
  if (!existing) return { ok: false, error: 'Item not found.' }

  const planned = planUpdateItem(input, existing)
  if (!planned.ok) return planned

  await db
    .update(sfResourcesItems)
    .set({
      label: planned.values.label,
      note: planned.values.note,
      status: planned.values.status,
      updatedAt: new Date(),
    })
    .where(eq(sfResourcesItems.id, id))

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

  await db.delete(sfResourcesItems).where(eq(sfResourcesItems.id, id))
  return { ok: true }
}

/** Items held by a user (assigned + lost). Empty id → []. */
export async function listItemsHeldByUser(holderUserId: string): Promise<ResourceItemRecord[]> {
  const id = holderUserId.trim()
  if (!id) return []
  const rows = await db
    .select()
    .from(sfResourcesItems)
    .where(
      and(
        eq(sfResourcesItems.holderKind, 'user'),
        eq(sfResourcesItems.holderId, id),
        inArray(sfResourcesItems.status, ['assigned', 'lost']),
      ),
    )
    .orderBy(asc(sfResourcesItems.label), asc(sfResourcesItems.id))
  return rows.map(mapItem)
}

async function applyHolderPlan(
  itemId: string,
  plan: {
    ok: true
    itemPatch: {
      status: ResourceItemStatus
      holderKind: ResourceHolderKind
      holderId: string
    }
    movements: ResourceMovementPlan[]
  },
): Promise<ItemMutationResult> {
  const now = new Date()
  await db.transaction(async (tx) => {
    await tx
      .update(sfResourcesItems)
      .set({
        status: plan.itemPatch.status,
        holderKind: plan.itemPatch.holderKind,
        holderId: plan.itemPatch.holderId,
        updatedAt: now,
      })
      .where(eq(sfResourcesItems.id, itemId))
    await insertMovementsInTx(tx, plan.movements, now)
  })

  const saved = await getItemById(itemId)
  if (!saved) return { ok: false, error: 'Failed to save item.' }
  return { ok: true, item: saved }
}

/**
 * Render handover before the holder write when the type requires a protocol.
 * Documents off / door disabled → empty ids and the issue still proceeds.
 * Render error → refuse; no movement and holder unchanged.
 */
async function resolveHandoverForIssue(input: {
  handoverDocumentRequired: boolean
  personUserId: string
  personName?: unknown
  itemLabel: string
  typeLabel: string
  actorUserId: unknown
}): Promise<
  | { ok: true; mediaId: string; documentLinkId: string }
  | { ok: false; error: string }
> {
  const handover = await resolveIssueHandoverProtocol(
    {
      handoverDocumentRequired: input.handoverDocumentRequired,
      personUserId: input.personUserId,
      personName: String(input.personName ?? ''),
      itemLabel: input.itemLabel,
      typeLabel: input.typeLabel,
      actorUserId: String(input.actorUserId ?? ''),
      authorized: true,
    },
    { renderViaDocuments: renderHandoverViaDocuments },
  )
  if (!handover.ok) return { ok: false, error: handover.error }
  return {
    ok: true,
    mediaId: handover.mediaId,
    documentLinkId: handover.documentLinkId,
  }
}

/** Latest issue movement media id for an item (empty when none). */
export async function latestIssueMediaIdForItem(itemId: string): Promise<string> {
  const movements = await listMovementsForItem(itemId)
  for (let i = movements.length - 1; i >= 0; i -= 1) {
    const row = movements[i]
    if (row?.kind === 'issue' && row.mediaId) return row.mediaId
  }
  return ''
}

export async function issueItemToUser(input: {
  itemId: string
  holderUserId: unknown
  actorUserId: unknown
  personName?: unknown
}): Promise<ItemMutationResult> {
  const id = String(input.itemId ?? '').trim()
  if (!id) return { ok: false, error: 'Missing item id.' }
  const existing = await getItemById(id)
  if (!existing) return { ok: false, error: 'Item not found.' }

  const type = await getTypeById(existing.typeId)
  const planned = planIssueToUser({
    item: existing,
    type: type ? { id: type.id, tracking: type.tracking } : null,
    holderUserId: input.holderUserId,
    actorUserId: input.actorUserId,
  })
  if (!planned.ok) return planned

  const holderUserId = String(input.holderUserId ?? '').trim()
  const handover = await resolveHandoverForIssue({
    handoverDocumentRequired: Boolean(type?.handoverDocumentRequired),
    personUserId: holderUserId,
    personName: input.personName,
    itemLabel: existing.label,
    typeLabel: type?.label ?? '',
    actorUserId: input.actorUserId,
  })
  if (!handover.ok) return handover

  return applyHolderPlan(id, {
    ok: true,
    itemPatch: planned.itemPatch,
    movements: attachHandoverIdsToIssueMovements(planned.movements, handover),
  })
}

export async function returnItemFromUser(input: {
  itemId: string
  actorUserId: unknown
}): Promise<ItemMutationResult> {
  const id = String(input.itemId ?? '').trim()
  if (!id) return { ok: false, error: 'Missing item id.' }
  const existing = await getItemById(id)
  if (!existing) return { ok: false, error: 'Item not found.' }

  const type = await getTypeById(existing.typeId)
  const planned = planReturnFromUser({
    item: existing,
    type: type ? { id: type.id, tracking: type.tracking } : null,
    actorUserId: input.actorUserId,
  })
  if (!planned.ok) return planned
  // Return never requires a document and does not call Documents.
  return applyHolderPlan(id, planned)
}

export async function markItemLost(input: {
  itemId: string
  actorUserId: unknown
}): Promise<ItemMutationResult> {
  const id = String(input.itemId ?? '').trim()
  if (!id) return { ok: false, error: 'Missing item id.' }
  const existing = await getItemById(id)
  if (!existing) return { ok: false, error: 'Item not found.' }

  const type = await getTypeById(existing.typeId)
  const planned = planMarkLost({
    item: existing,
    type: type ? { id: type.id, tracking: type.tracking } : null,
    actorUserId: input.actorUserId,
  })
  if (!planned.ok) return planned
  // Lost does not render a handover document.
  return applyHolderPlan(id, planned)
}

export async function transferItemToUser(input: {
  itemId: string
  toUserId: unknown
  actorUserId: unknown
  personName?: unknown
}): Promise<ItemMutationResult> {
  const id = String(input.itemId ?? '').trim()
  if (!id) return { ok: false, error: 'Missing item id.' }
  const existing = await getItemById(id)
  if (!existing) return { ok: false, error: 'Item not found.' }

  const type = await getTypeById(existing.typeId)
  const planned = planTransferToUser({
    item: existing,
    type: type ? { id: type.id, tracking: type.tracking } : null,
    toUserId: input.toUserId,
    actorUserId: input.actorUserId,
  })
  if (!planned.ok) return planned

  // Transfer renders for the issue half only. Refuse → neither movement written.
  const toUserId = String(input.toUserId ?? '').trim()
  const handover = await resolveHandoverForIssue({
    handoverDocumentRequired: Boolean(type?.handoverDocumentRequired),
    personUserId: toUserId,
    personName: input.personName,
    itemLabel: existing.label,
    typeLabel: type?.label ?? '',
    actorUserId: input.actorUserId,
  })
  if (!handover.ok) return handover

  return applyHolderPlan(id, {
    ok: true,
    itemPatch: planned.itemPatch,
    movements: attachHandoverIdsToIssueMovements(planned.movements, handover),
  })
}
