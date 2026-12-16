import React from 'react'
import { redirect } from 'next/navigation'

import {
  getAccessViewer,
  requireAdminArea,
  viewerMayAccessAdminResource,
} from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { bindSupportEmailStarterDefaults } from '../email-starters'
import { filterInboxTickets } from '../entry-rules'
import { ensureSeededKinds, listKindsInStore } from '../kinds-store'
import { listTicketsInStore } from '../entries-store'
import { SupportAdminNav } from './support-admin-nav'
import { InboxManager } from './inbox-manager'

export const metadata = {
  title: 'Inbox — Support — Starforge',
  description: 'Support staff inbox.',
}

type Args = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function one(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return String(value[0] ?? '').trim()
  return String(value ?? '').trim()
}

/** product:support — staff inbox (S4). View: app admin / admin.support view. */
export default async function SupportInboxPage({ searchParams }: Args) {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.support)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.support', 'view')
  if (!session?.user?.id) {
    redirect('/admin')
  }

  const viewer = await getAccessViewer()
  const canEdit =
    Boolean(viewer.isAppAdmin) ||
    (await viewerMayAccessAdminResource(viewer, 'admin.support', 'edit').catch(() => false))

  const params = await searchParams
  const mine = one(params.mine) === '1'
  const unassigned = one(params.unassigned) === '1'
  const kind = one(params.kind)
  const status = one(params.status)
  const overdue = one(params.overdue) === '1'
  const now = new Date()

  await ensureSeededKinds().catch(() => [])
  await bindSupportEmailStarterDefaults().catch(() => null)
  const kinds = await listKindsInStore()
  const allTickets = await listTicketsInStore()
  const filtered = filterInboxTickets(allTickets, {
    mine,
    unassigned,
    kind,
    status,
    overdue,
    staffUserId: session.user.id,
    now,
  })
  const byKey = new Map(kinds.map((row) => [row.key, row]))

  return (
    <section className="admin-section admin-layouts-full">
      <SupportAdminNav active="inbox" />
      <h2>Inbox</h2>
      <p className="lede admin-lede">
        Staff inbox. Filters: mine, unassigned, kind, status, overdue. Overdue is a chip —
        it does not escalate or reassign. Assign, reply, note, and status need edit access.
      </p>
      <InboxManager
        staffUserId={String(session.user.id)}
        canEdit={canEdit}
        kinds={kinds.map((row) => ({ key: row.key, label: row.label || row.key }))}
        tickets={filtered.map((ticket) => {
          const kindRow = byKey.get(ticket.kindKey)
          return {
            id: ticket.id,
            kindKey: ticket.kindKey,
            kindLabel: kindRow?.label?.trim() || ticket.kindKey,
            title: ticket.title,
            status: ticket.status,
            statusLabel: kindRow?.statusLabels?.[ticket.status]?.trim() || ticket.status,
            assigneeUserId: ticket.assigneeUserId,
            requesterUserId: ticket.requesterUserId,
            subjectLabel: ticket.subjectLabel,
            priority: ticket.priority,
            dueAt: ticket.dueAt?.toISOString() ?? null,
            createdAt: ticket.createdAt.toISOString(),
          }
        })}
      />
    </section>
  )
}
