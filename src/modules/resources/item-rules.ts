/**
 * Pure Resources individual-item rules (R1–R2).
 * Create refuses a non-empty holder. Update is label / note only —
 * it must not set a holder or move status to assigned, and writes no movement.
 */

import type { ResourceHolderKind, ResourceItemStatus, ResourceTracking } from './types'

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

export const RESOURCE_ITEM_STATUSES = ['in_stock', 'assigned', 'lost', 'retired'] as const

export const RESOURCE_HOLDER_KINDS = ['user', 'vehicle', 'depot'] as const

export type ItemCreateInput = {
  typeId?: unknown
  label?: unknown
  note?: unknown
  holderKind?: unknown
  holderId?: unknown
}

export type ItemCreateValues = {
  typeId: string
  label: string
  note: string
  status: 'in_stock'
  holderKind: ''
  holderId: ''
}

export type ItemTypeLookup = {
  id: string
  enabled: boolean
  tracking: ResourceTracking
} | null

/**
 * New individual item. Always in_stock with an empty holder.
 * A create that includes a holder is refused (issue is R2).
 * Empty label, unknown type, and disabled type are refused.
 */
export function planCreateItem(input: {
  fields: ItemCreateInput
  type: ItemTypeLookup
}): { ok: true; values: ItemCreateValues } | { ok: false; error: string } {
  const label = asTrimmed(input.fields.label)
  if (!label) return { ok: false, error: 'Item label is required.' }

  const typeId = asTrimmed(input.fields.typeId)
  if (!typeId) return { ok: false, error: 'Type is required.' }
  if (!input.type || input.type.id !== typeId) {
    return { ok: false, error: 'Unknown resource type.' }
  }
  if (!input.type.enabled) {
    return { ok: false, error: 'This resource type is disabled.' }
  }

  const holderKind = asTrimmed(input.fields.holderKind)
  const holderId = asTrimmed(input.fields.holderId)
  if (holderKind || holderId) {
    return {
      ok: false,
      error: 'A new item cannot have a holder. Issue is a later step.',
    }
  }

  return {
    ok: true,
    values: {
      typeId,
      label,
      note: asTrimmed(input.fields.note),
      status: 'in_stock',
      holderKind: '',
      holderId: '',
    },
  }
}

export type ItemUpdateInput = {
  label?: unknown
  note?: unknown
  /** Ignored for assignment — issue/return/lost own status. */
  status?: unknown
}

export type ItemUpdateValues = {
  label: string
  note: string
  /** Always the existing status. Update never assigns. */
  status: ResourceItemStatus
}

const STATUS_SET = new Set<string>(RESOURCE_ITEM_STATUSES)

export function isResourceItemStatus(raw: unknown): raw is ResourceItemStatus {
  return STATUS_SET.has(asTrimmed(raw))
}

/**
 * Update label / note only. Keeps the existing status.
 * Refuses when the caller asks to move status to assigned.
 * Does not set a holder and writes no movement.
 */
export function planUpdateItem(
  input: ItemUpdateInput,
  existing: { label: string; note: string; status: ResourceItemStatus },
): { ok: true; values: ItemUpdateValues } | { ok: false; error: string } {
  const label = asTrimmed(input.label !== undefined ? input.label : existing.label)
  if (!label) return { ok: false, error: 'Item label is required.' }

  const note = asTrimmed(input.note !== undefined ? input.note : existing.note)

  if (input.status !== undefined) {
    const asked = asTrimmed(input.status)
    if (asked === 'assigned' && existing.status !== 'assigned') {
      return { ok: false, error: 'Use issue to assign an item. This edit does not move status.' }
    }
    if (asked && asked !== existing.status) {
      return {
        ok: false,
        error: 'Status changes use issue, return, or lost. This edit keeps the current status.',
      }
    }
  }

  return {
    ok: true,
    values: {
      label,
      note,
      status: existing.status,
    },
  }
}

export function isResourceHolderKind(raw: unknown): raw is Exclude<ResourceHolderKind, ''> {
  return (RESOURCE_HOLDER_KINDS as readonly string[]).includes(asTrimmed(raw))
}
