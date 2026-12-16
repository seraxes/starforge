/**
 * product:support server door (S6).
 *
 *   import {
 *     SUPPORT_MODULE_ID,
 *     runSupportDoor,
 *     openTicket,
 *     listTicketsForSubject,
 *     listOpenTicketsForUser,
 *     getHomeSummary,
 *     canSubscribeSupportChannel,
 *   } from '@/modules/support/api.server'
 *
 * Pack action and this door share openTicketInStore. Mail and live inbox stay
 * on pack actions. When Support is off, helpers return `{ ok: false, reason: 'disabled' }`
 * and do not run work. No getMailer(). Shift-change uses Fleet via loadModuleDoor.
 */

import 'server-only'

import type { AccessViewer } from '@/core/acl/types'
import { viewerMayAccessAdminResource } from '@/core/acl/access'
import type { CompanyHomeRow } from '@/core/company-home/types'
import { decidePackHomeSummaryAccess } from '@/core/company-home/pack-view'
import type { FormFieldDef } from '@/modules/forms/api'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { listTicketsInStore } from './entries-store'
import { runSupportDoor, type SupportDoorResult } from './door'
import {
  planHomeSummaryRows,
  planListTicketsForSubject,
  type SupportHomeSummaryRow,
} from './shift-change-rules'
import { openTicketsForRequester } from './ticket-rules'
import {
  listTicketsForRequester,
  listTicketsForSubjectInStore,
  openTicketInStore,
  type OpenTicketResult,
} from './tickets-store'
import type { SupportTicketRecord } from './types'

export { SUPPORT_MODULE_ID } from './ids'
export { runSupportDoor } from './door'
export type { SupportDoorResult } from './door'
export { canSubscribeSupportChannel } from './realtime-acl'
export { planHomeSummary, planHomeSummaryRows } from './shift-change-rules'

/** Company home rows (new / overdue / unassigned). */
export type SupportHomeSummary = SupportHomeSummaryRow[]

export type OpenTicketDoorInput = {
  kindKey: string
  fields: FormFieldDef[]
  rawValues: Record<string, string>
  /** Signed-in opener. The client does not supply the requester id. */
  openerUserId: string
  /** Staff flag for who-may-open. Requester is always the opener on this door. */
  isStaff?: boolean
}

export type ListTicketsForSubjectInput = {
  subjectKind: string
  subjectId: string
}

export type ListTicketsForSubjectResult =
  | { ok: true; tickets: SupportTicketRecord[] }
  | { ok: false; error: string }

async function supportEnabled(): Promise<boolean> {
  const settings = await getSiteSettings()
  return isCatalogModuleEnabled(settings, MODULE_IDS.support)
}

/**
 * Open a ticket. Same write path as openSupportTicketAction.
 * Requester is the opener — the client does not supply a requester id.
 * Pack off → disabled (work does not run).
 */
export async function openTicket(
  input: OpenTicketDoorInput,
): Promise<SupportDoorResult<OpenTicketResult>> {
  return runSupportDoor(supportEnabled, () => {
    const openerUserId = String(input.openerUserId ?? '').trim()
    return openTicketInStore({
      kindKey: input.kindKey,
      fields: input.fields,
      rawValues: input.rawValues,
      openerUserId,
      requesterUserId: openerUserId,
      isStaff: input.isStaff === true,
    })
  })
}

/**
 * List tickets for one subject. Unknown subject kind refused.
 * Known kinds: vehicle, shift. Empty subject id refused.
 * The list is tickets only — no internal notes.
 * Pack off → disabled (work does not run).
 */
export async function listTicketsForSubject(
  input: ListTicketsForSubjectInput,
): Promise<SupportDoorResult<ListTicketsForSubjectResult>> {
  return runSupportDoor(supportEnabled, async () => {
    const subjectKind = String(input.subjectKind ?? '').trim()
    const subjectId = String(input.subjectId ?? '').trim()
    const gate = planListTicketsForSubject({
      subjectKind,
      subjectId,
      tickets: [],
    })
    if (!gate.ok) return gate
    const tickets = await listTicketsForSubjectInStore({ subjectKind, subjectId })
    return { ok: true as const, tickets }
  })
}

export type ListOpenTicketsForUserInput = {
  userId: string
  viewer: Pick<AccessViewer, 'isAppAdmin' | 'isRegistered' | 'userId' | 'groupIds'>
}

/**
 * Open tickets for one requester (Leaving page).
 * Reuses ticketsForRequester, then keeps status other than done / rejected.
 * Tickets only — no internal notes.
 * Pack off, or viewer without app admin / admin.support view → disabled.
 */
export async function listOpenTicketsForUser(
  input: ListOpenTicketsForUserInput,
): Promise<SupportDoorResult<SupportTicketRecord[]>> {
  return runSupportDoor(
    async () => {
      if (!(await supportEnabled())) return false
      const hasView = await viewerMayAccessAdminResource(
        input.viewer as AccessViewer,
        'admin.support',
        'view',
      ).catch(() => false)
      return decidePackHomeSummaryAccess({
        isAppAdmin: Boolean(input.viewer.isAppAdmin),
        hasPackView: hasView,
      })
    },
    async () => {
      const userId = String(input.userId ?? '').trim()
      if (!userId) return []
      const tickets = await listTicketsForRequester(userId)
      return openTicketsForRequester(tickets, userId)
    },
  )
}

/**
 * Company home rows. Pack off or missing pack view → disabled.
 * Pack on → new / overdue (warning) / unassigned rows.
 */
export async function getHomeSummary(
  viewer: Pick<AccessViewer, 'isAppAdmin' | 'isRegistered' | 'userId' | 'groupIds'>,
  now: Date = new Date(),
): Promise<SupportDoorResult<CompanyHomeRow[]>> {
  return runSupportDoor(
    async () => {
      if (!(await supportEnabled())) return false
      const hasView = await viewerMayAccessAdminResource(
        viewer as AccessViewer,
        'admin.support',
        'view',
      ).catch(() => false)
      return decidePackHomeSummaryAccess({
        isAppAdmin: Boolean(viewer.isAppAdmin),
        hasPackView: hasView,
      })
    },
    async () => {
      const tickets = await listTicketsInStore()
      return planHomeSummaryRows(tickets, now)
    },
  )
}
