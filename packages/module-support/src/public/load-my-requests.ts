/**
 * Server loader for /account/requests (My requests).
 * Client files must not import this (uses Forms api.server).
 */

import 'server-only'

import {
  getAccessViewer,
  viewerMayAccessAdminResource,
} from '@/core/acl/access'
import { loadFormDefinition } from '@/modules/forms/api.server'

import { listEntriesForTickets } from '../entries-store'
import { entriesVisibleToRequester, WORKWEAR_KIND_KEY } from '../entry-rules'
import { ensureSeededKinds, listKindsInStore } from '../kinds-store'
import { kindsForNewTicket, mayOpenKind } from '../ticket-rules'
import { listMyRequestRows } from '../tickets-store'
import type { SupportMyRequestDetail, SupportOpenableKind } from '../types'

export type MyRequestsPageData = {
  tickets: SupportMyRequestDetail[]
  openableKinds: SupportOpenableKind[]
  isStaff: boolean
  sessionUserId: string
}

export async function loadMyRequestsPage(sessionUserId: string): Promise<MyRequestsPageData> {
  await ensureSeededKinds()

  const viewer = await getAccessViewer()
  const isStaff =
    Boolean(viewer.isAppAdmin) ||
    (await viewerMayAccessAdminResource(viewer, 'admin.support', 'edit').catch(() => false))

  const tickets = await listMyRequestRows(sessionUserId)
  const allEntries = await listEntriesForTickets(tickets.map((row) => row.id))
  const byTicket = new Map<string, typeof allEntries>()
  for (const entry of allEntries) {
    const list = byTicket.get(entry.ticketId) ?? []
    list.push(entry)
    byTicket.set(entry.ticketId, list)
  }

  const details: SupportMyRequestDetail[] = tickets.map((ticket) => {
    const entries = entriesVisibleToRequester(byTicket.get(ticket.id) ?? [])
    const canWithdraw =
      ticket.kindKey === WORKWEAR_KIND_KEY && ticket.status === 'new'
    return { ...ticket, entries, canWithdraw }
  })

  const kinds = kindsForNewTicket(await listKindsInStore())

  const openableKinds: SupportOpenableKind[] = []
  for (const kind of kinds) {
    const allowed = mayOpenKind({
      whoMayOpen: kind.whoMayOpen,
      forAnotherPerson: false,
      isStaff,
    })
    if (!allowed.ok) continue
    const definitionId = kind.formDefinitionId.trim()
    if (!definitionId) continue

    const loaded = await loadFormDefinition(definitionId)
    if (loaded.isFallback && loaded.source !== 'database') continue

    openableKinds.push({
      key: kind.key,
      label: kind.label,
      formDefinitionId: definitionId,
      whoMayOpen: kind.whoMayOpen,
      fields: loaded.document.fields,
    })
  }

  return {
    tickets: details,
    openableKinds,
    isStaff,
    sessionUserId,
  }
}
