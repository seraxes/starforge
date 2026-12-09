import React from 'react'
import Link from 'next/link'

import { CORE_ADMIN_ROOT } from '@/core/admin-paths'
import {
  DashboardWidgetGrid,
  resolveDashboardWidgets,
  resolveEnabledDashboardModuleIds,
} from '@/core/dashboard'
import { DashboardSoftRefresh } from '@/core/dashboard/DashboardSoftRefresh'
import {
  getAdminAccessViewer,
  listViewerAllowedAdminResources,
  viewerMayAccessAdminResource,
  type AclAdminResourceKey,
} from '@/core/acl'
import {
  ensureSiteSettingsDefaults,
  isCatalogModuleEnabled,
} from '@/core/settings'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Dashboard — Starforge',
  description: 'Starforge admin Dashboard — site performance at a glance.',
}

/**
 * Starforge Dashboard — canonical URL `/admin`.
 * Do **not** redirect to `/admin/users` — Users is a child area, never the admin home.
 */
export default async function CoreAdminDashboardPage() {
  const settings = await ensureSiteSettingsDefaults()
  const viewer = await getAdminAccessViewer()
  const allowed: ReadonlySet<AclAdminResourceKey> | null = viewer.isAppAdmin
    ? null
    : await listViewerAllowedAdminResources(viewer)

  const enabledModuleIds = resolveEnabledDashboardModuleIds((moduleId) =>
    isCatalogModuleEnabled(settings, moduleId),
  )

  // Also mark modules that contribute widgets but are catalog-off so soft
  // shells still resolve (Media required stays on; Email can toggle off).
  const widgets = resolveDashboardWidgets({
    enabledModuleIds,
    allowedAreas: allowed,
    layout: settings.dashboardLayout,
  })

  const refreshedAt = new Date()
  const refreshSec = settings.dashboardRefreshIntervalSec
  const canEditLayout = await viewerMayAccessAdminResource(
    viewer,
    'admin.settings',
    'manage',
  )

  return (
    <section className="admin-section admin-layouts-full sf-dashboard">
      <header className="sf-dashboard-page-head">
        <div className="sf-dashboard-page-title">
          <h2>Dashboard</h2>
          <p className="lede admin-lede">Site performance at a glance.</p>
        </div>
        <div className="sf-dashboard-page-actions admin-control-row">
          <Link
            href={`${CORE_ADMIN_ROOT}/settings/dashboard`}
            className="gantry-toolbar-btn"
          >
            Customize
          </Link>
          <DashboardSoftRefresh
            intervalSec={refreshSec}
            initialRefreshedAt={refreshedAt.toISOString()}
          />
        </div>
      </header>
      <p className="sf-dashboard-page-note">
        Module cards use soft placeholders when a pack is off under{' '}
        <Link href={`${CORE_ADMIN_ROOT}/settings`}>Settings → Modules</Link>. Enable or disable
        cards under{' '}
        <Link href={`${CORE_ADMIN_ROOT}/settings/dashboard`}>Settings → Dashboard</Link>
        {canEditLayout ? '; size, order, and hide use each card’s cog' : ''}. Brochure pages live
        at <Link href={`${CORE_ADMIN_ROOT}/pages`}>Pages</Link>.
      </p>

      {widgets.length > 0 ? (
        <DashboardWidgetGrid widgets={widgets} canEditLayout={canEditLayout} />
      ) : (
        <p className="sf-dashboard-empty lede admin-lede">
          No dashboard cards yet. Enable modules under Settings → Modules to add Media, Email, and
          other widgets.
        </p>
      )}
    </section>
  )
}
