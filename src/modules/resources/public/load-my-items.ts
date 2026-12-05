/**
 * Server loader for /account/items (My items).
 * Client files must not import this.
 */

import 'server-only'

import { listItemsHeldByUser } from '../items-store'
import { listTypesInStore } from '../types-store'
import type { ResourcesMyItemsRow } from '../types'

export type MyItemsPageData = {
  items: ResourcesMyItemsRow[]
  sessionUserId: string
}

export async function loadMyItemsPage(sessionUserId: string): Promise<MyItemsPageData> {
  const userId = sessionUserId.trim()
  if (!userId) return { items: [], sessionUserId: '' }

  const [rows, types] = await Promise.all([
    listItemsHeldByUser(userId).catch(() => []),
    listTypesInStore().catch(() => []),
  ])
  const typeById = new Map(types.map((row) => [row.id, row.label || row.key]))

  return {
    sessionUserId: userId,
    items: rows.map((row) => ({
      id: row.id,
      label: row.label,
      typeLabel: typeById.get(row.typeId) ?? row.typeId,
      status: row.status,
    })),
  }
}
