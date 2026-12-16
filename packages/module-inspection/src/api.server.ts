/**
 * product:inspection server door (I4).
 *
 *   import {
 *     INSPECTION_MODULE_ID,
 *     runInspectionDoor,
 *     listRunsForSubject,
 *     getHomeSummary,
 *   } from '@/modules/inspection/api.server'
 *
 * Door id: `inspection-api`. Templates, items, and runs are in tree.
 * When Inspection is off, helpers return `{ ok: false, reason: 'disabled' }`
 * and do not run work. Start/finish writes stay in pack actions/stores.
 * A client file must not import this module.
 */

import 'server-only'

import type { AccessViewer } from '@/core/acl/types'
import { viewerMayAccessAdminResource } from '@/core/acl/access'
import type { CompanyHomeRow } from '@/core/company-home/types'
import { decidePackHomeSummaryAccess } from '@/core/company-home/pack-view'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { runInspectionDoor, type InspectionDoorResult } from './door'
import {
  collectKnownSubjectKinds,
  planListRunsForSubject,
} from './home-summary-rules'
import { loadInspectionHomeSummaryRows } from './home-summary-store'
import { listRunsForSubjectInStore } from './runs-store'
import { listTemplatesInStore } from './templates-store'
import type { InspectionRunRecord } from './types'

export { INSPECTION_MODULE_ID } from './ids'
export { runInspectionDoor } from './door'
export type { InspectionDoorResult } from './door'
export {
  collectKnownSubjectKinds,
  planInspectionHomeSummary,
  planListRunsForSubject,
} from './home-summary-rules'

/** Company home rows (unfinished / failed). */
export type InspectionHomeSummary = CompanyHomeRow[]

export type ListRunsForSubjectInput = {
  subjectKind: string
  subjectId: string
}

export type ListRunsForSubjectResult =
  | { ok: true; runs: InspectionRunRecord[] }
  | { ok: false; error: string }

async function inspectionEnabled(): Promise<boolean> {
  const settings = await getSiteSettings()
  return isCatalogModuleEnabled(settings, MODULE_IDS.inspection)
}

/**
 * List runs for one subject. Empty kind / empty id refused.
 * A subject kind that no template uses is refused.
 * Known kind with no runs for that id → [].
 * Pack off → disabled (work does not run).
 */
export async function listRunsForSubject(
  input: ListRunsForSubjectInput,
): Promise<InspectionDoorResult<ListRunsForSubjectResult>> {
  return runInspectionDoor(inspectionEnabled, async () => {
    const subjectKind = String(input.subjectKind ?? '').trim()
    const subjectId = String(input.subjectId ?? '').trim()
    const templates = await listTemplatesInStore()
    const knownSubjectKinds = collectKnownSubjectKinds(templates)
    const gate = planListRunsForSubject({
      subjectKind,
      subjectId,
      knownSubjectKinds,
      runs: [],
    })
    if (!gate.ok) return gate
    const runs = await listRunsForSubjectInStore({ subjectKind, subjectId })
    return { ok: true as const, runs }
  })
}

/**
 * Company home rows. Pack off or missing pack view → disabled.
 * Pack on → unfinished (incomplete) / failed rows. Pass is not a row.
 */
export async function getHomeSummary(
  viewer: Pick<AccessViewer, 'isAppAdmin' | 'isRegistered' | 'userId' | 'groupIds'>,
  _now: Date = new Date(),
): Promise<InspectionDoorResult<CompanyHomeRow[]>> {
  return runInspectionDoor(
    async () => {
      if (!(await inspectionEnabled())) return false
      const hasView = await viewerMayAccessAdminResource(
        viewer as AccessViewer,
        'admin.inspection',
        'view',
      ).catch(() => false)
      return decidePackHomeSummaryAccess({
        isAppAdmin: Boolean(viewer.isAppAdmin),
        hasPackView: hasView,
      })
    },
    () => loadInspectionHomeSummaryRows(),
  )
}
