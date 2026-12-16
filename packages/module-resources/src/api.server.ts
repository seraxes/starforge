/**
 * product:resources server door (R1–R3).
 *
 *   import {
 *     RESOURCES_MODULE_ID,
 *     runResourcesDoor,
 *     listHeldBy,
 *     getHomeSummary,
 *     listResourceDepots,
 *   } from '@/modules/resources/api.server'
 *
 * When Resources is off, helpers return `{ ok: false, reason: 'disabled' }`
 * and do not run work. Type / item writes stay inside the pack (actions / stores).
 * Handover render is pack-internal (issue / transfer), not on this door.
 * A client file must not import this module.
 */

import 'server-only'

import type { AccessViewer } from '@/core/acl/types'
import { viewerMayAccessAdminResource } from '@/core/acl/access'
import type { CompanyHomeRow } from '@/core/company-home/types'
import { decidePackHomeSummaryAccess } from '@/core/company-home/pack-view'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { runResourcesDoor, type ResourcesDoorResult } from './door'
import { loadResourceDepotList } from './depot-catalog'
import { listDepotsInStore } from './depots-store'
import { listFleetPublishedStations } from './fleet-door'
import { loadResourcesHomeSummaryRows } from './home-summary-store'
import { listItemsHeldByUser } from './items-store'
import type { ResourceDepotListRow, ResourceItemRecord } from './types'

export { RESOURCES_MODULE_ID } from './ids'
export { runResourcesDoor } from './door'
export type { ResourcesDoorResult } from './door'
export { planResourcesHomeSummary } from './home-summary-rules'

/** Company home rows (items out / low stock stub). */
export type ResourcesHomeSummary = CompanyHomeRow[]

export type ListHeldByInput = {
  holderKind: string
  holderId: string
}

async function resourcesEnabled(): Promise<boolean> {
  const settings = await getSiteSettings()
  return isCatalogModuleEnabled(settings, MODULE_IDS.resources)
}

/**
 * Items held by a person (holder kind user).
 * Assigned and lost included; in_stock hidden. Empty user id → [].
 * Pack off → disabled (work does not run).
 */
export async function listHeldBy(
  input: ListHeldByInput,
): Promise<ResourcesDoorResult<ResourceItemRecord[]>> {
  return runResourcesDoor(resourcesEnabled, async () => {
    const holderId = String(input.holderId ?? '').trim()
    const holderKind = String(input.holderKind ?? '').trim()
    if (!holderId || holderKind !== 'user') return []
    return listItemsHeldByUser(holderId)
  })
}

/**
 * Company home rows. Pack off or missing pack view → disabled.
 * Items out = assigned. Low stock = 0 until R4.
 */
export async function getHomeSummary(
  viewer: Pick<AccessViewer, 'isAppAdmin' | 'isRegistered' | 'userId' | 'groupIds'>,
  _now: Date = new Date(),
): Promise<ResourcesDoorResult<CompanyHomeRow[]>> {
  return runResourcesDoor(
    async () => {
      if (!(await resourcesEnabled())) return false
      const hasView = await viewerMayAccessAdminResource(
        viewer as AccessViewer,
        'admin.resources',
        'view',
      ).catch(() => false)
      return decidePackHomeSummaryAccess({
        isAppAdmin: Boolean(viewer.isAppAdmin),
        hasPackView: hasView,
      })
    },
    () => loadResourcesHomeSummaryRows(),
  )
}

/**
 * Depot picker list.
 * Fleet on → published stations as `{ id, label }` (shortName, then title, then id).
 * Does not append Resources depot keys, even when the station list is empty.
 * Fleet disabled → Resources depot key list.
 * Thrown Fleet call → empty list (logged).
 * Pack off → disabled (work does not run).
 */
export async function listResourceDepots(): Promise<
  ResourcesDoorResult<ResourceDepotListRow[]>
> {
  return runResourcesDoor(resourcesEnabled, () =>
    loadResourceDepotList({
      listFleetStations: listFleetPublishedStations,
      listDepots: async () => listDepotsInStore(),
    }),
  )
}
