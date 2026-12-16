/**
 * Pure Resources Company home row planning.
 * Low stock stays 0 until R4 (no sf_resources_stock).
 */

import type { CompanyHomeRow } from '@/core/company-home/types'

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

export type ResourcesHomeSummaryInput = {
  items: ReadonlyArray<{ status: string }>
}

/** Items out (assigned) + low stock stub (0 until R4). */
export function planResourcesHomeSummary(
  input: ResourcesHomeSummaryInput,
): CompanyHomeRow[] {
  let itemsOut = 0
  for (const item of input.items) {
    if (asTrimmed(item.status) === 'assigned') itemsOut += 1
  }

  return [
    {
      key: 'resources.items_out',
      label: 'Items out',
      count: itemsOut,
      href: '/admin/resources/items',
      tone: 'default',
    },
    {
      key: 'resources.low_stock',
      label: 'Low stock',
      count: 0,
      href: '/admin/resources/items',
      tone: 'default',
    },
  ]
}
