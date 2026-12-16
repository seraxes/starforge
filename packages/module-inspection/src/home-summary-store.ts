/**
 * Inspection Company home data load (I4). Maps counts via home-summary-rules.
 */

import 'server-only'

import type { CompanyHomeRow } from '@/core/company-home/types'

import { planInspectionHomeSummary } from './home-summary-rules'
import { listRunsInStore } from './runs-store'

/** Load runs and plan Company home rows (unfinished + failed). */
export async function loadInspectionHomeSummaryRows(): Promise<CompanyHomeRow[]> {
  const runs = await listRunsInStore()
  return planInspectionHomeSummary(
    runs.map((row) => ({ result: row.result })),
  )
}
