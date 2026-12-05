/**
 * Pure Resources issue / return / lost / transfer rules (R2–R3).
 * Person holder only. Document ids start empty; R3 handover fills issue rows.
 * Counted / vehicle / depot refused. Tests do not need a database.
 */

import type {
  ResourceHolderKind,
  ResourceItemRecord,
  ResourceItemStatus,
  ResourceMovementPlan,
  ResourceTracking,
} from './types'

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

export type MovementTypeLookup = {
  id: string
  tracking: ResourceTracking
} | null

export type ItemHolderPatch = {
  status: ResourceItemStatus
  holderKind: ResourceHolderKind
  holderId: string
}

export type MovementPlanOk = {
  ok: true
  itemPatch: ItemHolderPatch
  movements: ResourceMovementPlan[]
}

export type MovementPlanFail = { ok: false; error: string }

function refuseCounted(type: MovementTypeLookup): MovementPlanFail | null {
  if (!type) return { ok: false, error: 'Unknown resource type.' }
  if (type.tracking === 'counted') {
    return { ok: false, error: 'Counted stock cannot be issued or returned here.' }
  }
  return null
}

function refuseNonUserHolderKind(raw: unknown): MovementPlanFail | null {
  const kind = asTrimmed(raw)
  if (!kind) return { ok: false, error: 'Holder user id is required.' }
  if (kind === 'vehicle' || kind === 'depot') {
    return { ok: false, error: 'Only a person holder is allowed in this step.' }
  }
  if (kind !== 'user') {
    return { ok: false, error: 'Only a person holder is allowed in this step.' }
  }
  return null
}

function movementPlan(input: {
  itemId: string
  typeId: string
  kind: ResourceMovementPlan['kind']
  holderId: string
  actorUserId: string
}): ResourceMovementPlan {
  return {
    itemId: input.itemId,
    typeId: input.typeId,
    kind: input.kind,
    quantity: 1,
    holderKind: 'user',
    holderId: input.holderId,
    actorUserId: input.actorUserId,
    documentLinkId: '',
    mediaId: '',
    ticketId: '',
  }
}

/**
 * Issue an in_stock individual item to a person.
 * Assigned / lost / empty user id / counted / vehicle / depot refused.
 */
export function planIssueToUser(input: {
  item: Pick<ResourceItemRecord, 'id' | 'typeId' | 'status' | 'holderKind' | 'holderId'>
  type: MovementTypeLookup
  holderUserId: unknown
  actorUserId: unknown
}): MovementPlanOk | MovementPlanFail {
  const counted = refuseCounted(input.type)
  if (counted) return counted

  const actorUserId = asTrimmed(input.actorUserId)
  if (!actorUserId) return { ok: false, error: 'Actor is required.' }

  const holderUserId = asTrimmed(input.holderUserId)
  if (!holderUserId) return { ok: false, error: 'Holder user id is required.' }

  if (input.item.status === 'lost') {
    return { ok: false, error: 'A lost item cannot be issued.' }
  }
  if (input.item.status === 'assigned') {
    return { ok: false, error: 'This item is already assigned.' }
  }
  if (input.item.status !== 'in_stock') {
    return { ok: false, error: 'Only an in-stock item can be issued.' }
  }
  if (input.item.holderKind || input.item.holderId) {
    return { ok: false, error: 'Only an in-stock item with no holder can be issued.' }
  }

  const typeId = input.type!.id
  return {
    ok: true,
    itemPatch: {
      status: 'assigned',
      holderKind: 'user',
      holderId: holderUserId,
    },
    movements: [
      movementPlan({
        itemId: input.item.id,
        typeId,
        kind: 'issue',
        holderId: holderUserId,
        actorUserId,
      }),
    ],
  }
}

/**
 * Return an assigned individual item. Clears the holder.
 * In-stock / lost / counted refused. Records the user who held it.
 */
export function planReturnFromUser(input: {
  item: Pick<ResourceItemRecord, 'id' | 'typeId' | 'status' | 'holderKind' | 'holderId'>
  type: MovementTypeLookup
  actorUserId: unknown
}): MovementPlanOk | MovementPlanFail {
  const counted = refuseCounted(input.type)
  if (counted) return counted

  const actorUserId = asTrimmed(input.actorUserId)
  if (!actorUserId) return { ok: false, error: 'Actor is required.' }

  if (input.item.status === 'lost') {
    return { ok: false, error: 'A lost item cannot be returned.' }
  }
  if (input.item.status === 'in_stock') {
    return { ok: false, error: 'An in-stock item cannot be returned.' }
  }
  if (input.item.status !== 'assigned') {
    return { ok: false, error: 'Only an assigned item can be returned.' }
  }

  const kindGate = refuseNonUserHolderKind(input.item.holderKind)
  if (kindGate) return kindGate

  const holderId = asTrimmed(input.item.holderId)
  if (!holderId) return { ok: false, error: 'Holder user id is required.' }

  const typeId = input.type!.id
  return {
    ok: true,
    itemPatch: {
      status: 'in_stock',
      holderKind: '',
      holderId: '',
    },
    movements: [
      movementPlan({
        itemId: input.item.id,
        typeId,
        kind: 'return',
        holderId,
        actorUserId,
      }),
    ],
  }
}

/**
 * Mark an assigned item lost. Holder stays. One lost movement.
 */
export function planMarkLost(input: {
  item: Pick<ResourceItemRecord, 'id' | 'typeId' | 'status' | 'holderKind' | 'holderId'>
  type: MovementTypeLookup
  actorUserId: unknown
}): MovementPlanOk | MovementPlanFail {
  const counted = refuseCounted(input.type)
  if (counted) return counted

  const actorUserId = asTrimmed(input.actorUserId)
  if (!actorUserId) return { ok: false, error: 'Actor is required.' }

  if (input.item.status !== 'assigned') {
    return { ok: false, error: 'Only an assigned item can be marked lost.' }
  }

  const kindGate = refuseNonUserHolderKind(input.item.holderKind)
  if (kindGate) return kindGate

  const holderId = asTrimmed(input.item.holderId)
  if (!holderId) return { ok: false, error: 'Holder user id is required.' }

  const typeId = input.type!.id
  return {
    ok: true,
    itemPatch: {
      status: 'lost',
      holderKind: 'user',
      holderId,
    },
    movements: [
      movementPlan({
        itemId: input.item.id,
        typeId,
        kind: 'lost',
        holderId,
        actorUserId,
      }),
    ],
  }
}

/**
 * Give an assigned item to another person: return then issue, both or neither.
 * If either step would fail, refuse and write no movements.
 */
export function planTransferToUser(input: {
  item: Pick<ResourceItemRecord, 'id' | 'typeId' | 'status' | 'holderKind' | 'holderId'>
  type: MovementTypeLookup
  toUserId: unknown
  actorUserId: unknown
}): MovementPlanOk | MovementPlanFail {
  const toUserId = asTrimmed(input.toUserId)
  if (!toUserId) return { ok: false, error: 'Holder user id is required.' }

  const returned = planReturnFromUser({
    item: input.item,
    type: input.type,
    actorUserId: input.actorUserId,
  })
  if (!returned.ok) return returned

  const afterReturn: Pick<
    ResourceItemRecord,
    'id' | 'typeId' | 'status' | 'holderKind' | 'holderId'
  > = {
    id: input.item.id,
    typeId: input.item.typeId,
    status: returned.itemPatch.status,
    holderKind: returned.itemPatch.holderKind,
    holderId: returned.itemPatch.holderId,
  }

  const issued = planIssueToUser({
    item: afterReturn,
    type: input.type,
    holderUserId: toUserId,
    actorUserId: input.actorUserId,
  })
  if (!issued.ok) return issued

  return {
    ok: true,
    itemPatch: issued.itemPatch,
    movements: [...returned.movements, ...issued.movements],
  }
}

/**
 * listHeldBy filter: user holder + matching id; assigned and lost; hide in_stock.
 * Empty user id → []. Another user's item is not included.
 */
export function filterItemsHeldByUser(
  items: readonly ResourceItemRecord[],
  input: { holderKind: unknown; holderId: unknown },
): ResourceItemRecord[] {
  const holderId = asTrimmed(input.holderId)
  if (!holderId) return []
  const holderKind = asTrimmed(input.holderKind)
  if (holderKind !== 'user') return []

  return items.filter(
    (row) =>
      row.holderKind === 'user' &&
      row.holderId === holderId &&
      (row.status === 'assigned' || row.status === 'lost'),
  )
}
