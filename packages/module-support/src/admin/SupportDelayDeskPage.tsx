import React from 'react'
import { redirect } from 'next/navigation'

import {
  getAccessViewer,
  requireAdminArea,
  viewerMayAccessAdminResource,
} from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import {
  clampPage,
  countDelayDeskTabs,
  DELAY_REPORT_KIND_KEY,
  isDelayDeskTab,
  pageSlice,
  ticketsForDelayTab,
  type DelayDeskTab,
} from '../delay-desk'
import { listEntriesForTickets, listTicketsInStore } from '../entries-store'
import { getKindByKey } from '../kinds-store'
import { SupportAdminNav } from './support-admin-nav'
import { DelayDeskManager } from './delay-desk-manager'

export const metadata = {
  title: 'Delay desk — Support — Starforge',
  description: 'Delay report desk.',
}

type Args = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const PAGE_SIZE = 10

function one(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return String(value[0] ?? '').trim()
  return String(value ?? '').trim()
}

/** product:support — delay desk (inbox for kind delay_report). */
export default async function SupportDelayDeskPage({ searchParams }: Args) {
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
  const tabRaw = one(params.tab) || 'submitted'
  const tab: DelayDeskTab = isDelayDeskTab(tabRaw) ? tabRaw : 'submitted'
  const pageRaw = Number(one(params.page) || '1') || 1
  const logPageRaw = Number(one(params.logPage) || '1') || 1

  const allTickets = await listTicketsInStore()
  const delays = allTickets.filter((row) => row.kindKey === DELAY_REPORT_KIND_KEY)
  const counts = countDelayDeskTabs(delays)
  const tabRows = ticketsForDelayTab(delays, tab)
  const page = clampPage(pageRaw, PAGE_SIZE, tabRows.length)
  const cards = pageSlice(tabRows, page, PAGE_SIZE)

  const logAll = await listEntriesForTickets(delays.map((row) => row.id))
  const logNewestFirst = [...logAll].reverse()
  const logPage = clampPage(logPageRaw, PAGE_SIZE, logNewestFirst.length)
  const log = pageSlice(logNewestFirst, logPage, PAGE_SIZE)

  const kind = await getKindByKey(DELAY_REPORT_KIND_KEY)

  return (
    <section className="admin-section admin-layouts-full">
      <SupportAdminNav active="delay" />
      <h2>Delay desk</h2>
      <p className="lede admin-lede">
        Inbox for delay reports. Tabs: submitted, forwarded, accepted, rejected, and all.
        Waiting is not a tab. A status write stays here — no redirect. Fleet is not called.
      </p>
      <DelayDeskManager
        tab={tab}
        page={page}
        logPage={logPage}
        pageSize={PAGE_SIZE}
        revision={0}
        counts={counts}
        canEdit={canEdit}
        cards={cards.map((row) => ({
          id: row.id,
          kindKey: row.kindKey,
          status: row.status,
          statusLabel: kind?.statusLabels?.[row.status]?.trim() || row.status,
          title: row.title,
          subjectLabel: row.subjectLabel,
          createdAt: row.createdAt.toISOString(),
        }))}
        log={log.map((entry) => ({
          id: entry.id,
          ticketId: entry.ticketId,
          type: entry.type,
          body: entry.body,
          createdAt: entry.createdAt.toISOString(),
        }))}
      />
    </section>
  )
}
