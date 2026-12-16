/**
 * Resources movement log store (R2–R3). Append-only — no update, no delete.
 */

import 'server-only'

import { asc, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'

import { sfResourcesMovements } from '@/modules/resources/schema'
import type { ResourceMovementKind, ResourceMovementPlan, ResourceMovementRecord } from './types'
import { isResourceHolderKind } from './item-rules'

function newId(): string {
  return `rmov_${randomUUID().replace(/-/g, '')}`
}

const KIND_SET = new Set<string>(['issue', 'return', 'lost'])

function mapMovement(row: typeof sfResourcesMovements.$inferSelect): ResourceMovementRecord {
  const kindRaw = (row.kind ?? '').trim()
  const kind: ResourceMovementKind = KIND_SET.has(kindRaw)
    ? (kindRaw as ResourceMovementKind)
    : 'issue'
  const holderRaw = (row.holderKind ?? '').trim()
  return {
    id: row.id,
    itemId: (row.itemId ?? '').trim(),
    typeId: (row.typeId ?? '').trim(),
    kind,
    quantity: typeof row.quantity === 'number' ? row.quantity : 1,
    holderKind: isResourceHolderKind(holderRaw) ? holderRaw : '',
    holderId: (row.holderId ?? '').trim(),
    actorUserId: (row.actorUserId ?? '').trim(),
    documentLinkId: (row.documentLinkId ?? '').trim(),
    mediaId: (row.mediaId ?? '').trim(),
    ticketId: (row.ticketId ?? '').trim(),
    createdAt: row.createdAt,
  }
}

export async function listMovementsForItem(
  itemId: string,
): Promise<ResourceMovementRecord[]> {
  const id = itemId.trim()
  if (!id) return []
  const rows = await db
    .select()
    .from(sfResourcesMovements)
    .where(eq(sfResourcesMovements.itemId, id))
    .orderBy(asc(sfResourcesMovements.createdAt), asc(sfResourcesMovements.id))
  return rows.map(mapMovement)
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Insert planned movements inside an open transaction. */
export async function insertMovementsInTx(
  tx: Tx,
  plans: readonly ResourceMovementPlan[],
  createdAt: Date = new Date(),
): Promise<void> {
  if (plans.length === 0) return
  await tx.insert(sfResourcesMovements).values(
    plans.map((plan) => ({
      id: newId(),
      itemId: plan.itemId,
      typeId: plan.typeId,
      kind: plan.kind,
      quantity: plan.quantity,
      holderKind: plan.holderKind,
      holderId: plan.holderId,
      actorUserId: plan.actorUserId,
      documentLinkId: plan.documentLinkId,
      mediaId: plan.mediaId,
      ticketId: plan.ticketId,
      createdAt,
    })),
  )
}
