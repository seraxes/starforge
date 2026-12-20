import React from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import {
  getAdminAccessViewer,
  viewerMayAccessAdminResource,
} from '@/core/acl/access'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { parseChatReportSnapshot } from '../client-rules'
import { callChatDoor } from '../pinned-door'
import { ChatReportsQueue } from './ChatReportsQueue'

export const metadata = {
  title: 'Chat reports — Starforge',
  description: 'Review queue for chat message reports.',
}

/** product:chat report queue. Lists reports only. Staff do not browse inboxes. */
export default async function ChatReportsPage() {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.chat)) {
    redirect('/admin/settings')
  }

  const viewer = await getAdminAccessViewer()
  const allowed =
    viewer.isAppAdmin ||
    (await viewerMayAccessAdminResource(viewer, 'admin.chat', 'edit'))
  if (!allowed) {
    redirect('/admin')
  }

  const canManageChat = await viewerMayAccessAdminResource(
    viewer,
    'admin.chat',
    'edit',
  )
  const door = await callChatDoor<{
    ok: boolean
    reports: Array<{
      id: string
      reporterId: string
      messageId: string
      reason: string
      status: 'open' | 'resolved'
      snapshot: string
      senderId: string
      createdAt: Date
      resolvedAt: Date | null
    }>
  }>('listChatReports', {
    isAppAdmin: viewer.isAppAdmin,
    canManageChat,
  })
  const reports = door?.ok && door.value.ok ? door.value.reports : []
  const parsed = reports.map((report) => {
    const snapshot = parseChatReportSnapshot(report.snapshot)
    const target = snapshot.find((item) => item.id === report.messageId)
    return {
      report,
      snapshot,
      senderId: report.senderId.trim() || target?.senderId?.trim() || '',
    }
  })
  const senderIds = [...new Set(parsed.map((row) => row.senderId).filter(Boolean))]
  const disabledDoor =
    senderIds.length > 0
      ? await callChatDoor<{ ok: boolean; disabledUserIds: string[] }>(
          'listChatDisabled',
          {
            userIds: senderIds,
            isAppAdmin: viewer.isAppAdmin,
            canManageChat,
          },
        )
      : null
  const disabled = new Set(
    disabledDoor?.ok && disabledDoor.value.ok ? disabledDoor.value.disabledUserIds : [],
  )
  const rows = parsed.map(({ report, snapshot, senderId }) => ({
    id: report.id,
    reporterId: report.reporterId,
    messageId: report.messageId,
    reason: report.reason,
    status: report.status,
    createdAt: report.createdAt.toISOString(),
    resolvedAt: report.resolvedAt ? report.resolvedAt.toISOString() : null,
    snapshot,
    senderId,
    senderChatDisabled: disabled.has(senderId),
  }))

  return (
    <section className="admin-section admin-layouts-full">
      <h2>Chat reports</h2>
      <p className="lede admin-lede">
        Open and resolved message reports. The snapshot is the only thread text
        this queue shows. Resolving a report deletes that snapshot. Module on/off:{' '}
        <Link href="/admin/settings">Settings → Modules</Link>.
      </p>
      <ChatReportsQueue rows={rows} />
    </section>
  )
}
