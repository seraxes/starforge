/**
 * Resources Company home data load. Maps counts via home-summary-rules.
 */

import 'server-only'

import type { CompanyHomeRow } from '@/core/company-home/types'

import { planResourcesHomeSummary } from './home-summary-rules'
import { listItemsInStore } from './items-store'

/** Load items and plan Company home rows. Low stock stays 0 until R4. */
export async function loadResourcesHomeSummaryRows(): Promise<CompanyHomeRow[]> {
  const items = await listItemsInStore()
  return planResourcesHomeSummary({
    items: items.map((row) => ({ status: row.status })),
  })
}
