import React from 'react'
import Link from 'next/link'

import { listDashboardCatalogEntries } from '@/core/dashboard/resolve'
import { getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import {
  DashboardSettingsForm,
  type DashboardCatalogRow,
} from './dashboard-settings-form'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Settings — Dashboard — Starforge',
  description: 'Enable Dashboard cards and set refresh interval and online window.',
}

export default async function AdminSettingsDashboardPage() {
  const settings = await getSiteSettings()
  const catalog: DashboardCatalogRow[] = listDashboardCatalogEntries().map((entry) => ({
    ...entry,
    moduleEnabled: isCatalogModuleEnabled(settings, entry.moduleId),
  }))

  return (
    <section className="admin-section admin-layouts-full">
      <h2>Settings — Dashboard</h2>
      <p className="lede admin-lede">
        Enable or disable cards on <Link href="/admin">Dashboard</Link>. Size, order, and hide use
        each card’s cog there. Soft-refresh and online-window knobs stay here. Other topics:{' '}
        <Link href="/admin/settings">Modules</Link>,{' '}
        <Link href="/admin/settings/performance">Performance</Link>,{' '}
        <Link href="/admin/settings/admin-ux">Admin UX</Link>.
      </p>
      <DashboardSettingsForm
        key={[
          settings.dashboardRefreshIntervalSec,
          settings.dashboardOnlineWindowMin,
          JSON.stringify(settings.dashboardLayout),
        ].join(':')}
        dashboardRefreshIntervalSec={settings.dashboardRefreshIntervalSec}
        dashboardOnlineWindowMin={settings.dashboardOnlineWindowMin}
        layout={settings.dashboardLayout}
        catalog={catalog}
      />
    </section>
  )
}
