import React from 'react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import {
  getAccessViewer,
  requireAdminArea,
  viewerMayAccessAdminResource,
} from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { getTicketById, listEntriesForTicket } from '../entries-store'
import { isTicketOverdue } from '../entry-rules'
import { getKindByKey } from '../kinds-store'
import { SupportAdminNav } from './support-admin-nav'
import { TicketDetailManager } from './ticket-detail-manager'

export const metadata = {
  title: 'Request — Support — Starforge',
  description: 'Support ticket thread.',
}

type Args = { params: Promise<{ ticketId: string }> }

/** product:support — staff ticket detail + entry log (S4). */
export default async function SupportTicketPage({ params }: Args) {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.support)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.support', 'view')
  if (!session?.user?.id) {
    redirect('/admin')
  }

  const { ticketId } = await params
  const ticket = await getTicketById(ticketId)
  if (!ticket) notFound()

  const viewer = await getAccessViewer()
  const canEdit =
    Boolean(viewer.isAppAdmin) ||
    (await viewerMayAccessAdminResource(viewer, 'admin.support', 'edit').catch(() => false))

  const kind = await getKindByKey(ticket.kindKey)
  const entries = await listEntriesForTicket(ticket.id)
  const now = new Date()

  return (
    <section className="admin-section admin-layouts-full">
      <SupportAdminNav active="inbox" />
      <p>
        <Link href="/admin/support" className="gantry-toolbar-btn">
          ← Inbox
        </Link>
      </p>
      <h2>Request</h2>
      <TicketDetailManager
        canEdit={canEdit}
        staffUserId={String(session.user.id)}
        ticket={{
          id: ticket.id,
          kindKey: ticket.kindKey,
          kindLabel: kind?.label?.trim() || ticket.kindKey,
          title: ticket.title,
          status: ticket.status,
          statusLabel: kind?.statusLabels?.[ticket.status]?.trim() || ticket.status,
          assigneeUserId: ticket.assigneeUserId,
          requesterUserId: ticket.requesterUserId,
          subjectLabel: ticket.subjectLabel,
          resolutionNote: ticket.resolutionNote,
          dueAt: ticket.dueAt?.toISOString() ?? null,
          resolvedAt: ticket.resolvedAt?.toISOString() ?? null,
          createdAt: ticket.createdAt.toISOString(),
          overdue: isTicketOverdue(ticket, now),
        }}
        entries={entries.map((entry) => ({
          id: entry.id,
          type: entry.type,
          body: entry.body,
          mediaIds: entry.mediaIds,
          authorUserId: entry.authorUserId,
          createdAt: entry.createdAt.toISOString(),
        }))}
      />
    </section>
  )
}
