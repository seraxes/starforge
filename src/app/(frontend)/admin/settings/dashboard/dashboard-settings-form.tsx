'use client'

import React, { useActionState, useMemo, useState } from 'react'
import Link from 'next/link'

import {
  DASHBOARD_CATALOG_GROUPS,
  dashboardWidgetCatalogGroup,
  type DashboardCatalogGroupId,
} from '@/core/dashboard/catalog-groups'
import {
  defaultDashboardLayout,
  isDashboardWidgetPinned,
  mergeDashboardLayoutWithCatalog,
  type DashboardLayoutDocument,
  type DashboardLayoutWidget,
} from '@/core/dashboard/layout-document'
import type { DashboardWidgetSize } from '@/core/dashboard/types'
import {
  updateDashboardSettingsAction,
  type SettingsActionState,
} from '@/core/settings/actions'
import {
  DASHBOARD_ONLINE_WINDOW_MIN_MAX,
  DASHBOARD_ONLINE_WINDOW_MIN_MIN,
  DASHBOARD_REFRESH_INTERVAL_SEC_MAX,
  DASHBOARD_REFRESH_INTERVAL_SEC_MIN,
} from '@/core/settings/defaults'

import { useNotifySavedOnOk } from '../../admin-toast'

export type DashboardCatalogRow = {
  moduleId: string
  id: string
  title: string
  order: number
  size: DashboardWidgetSize
  pinned: boolean
  moduleEnabled: boolean
}

type Props = {
  dashboardRefreshIntervalSec: number
  dashboardOnlineWindowMin: number
  layout: DashboardLayoutDocument | null
  catalog: DashboardCatalogRow[]
}

const initialState: SettingsActionState = {}

function buildEditorLayout(
  layout: DashboardLayoutDocument | null,
  catalog: DashboardCatalogRow[],
): DashboardLayoutDocument {
  return mergeDashboardLayoutWithCatalog(
    layout,
    catalog.map((c) => ({ id: c.id, order: c.order, size: c.size })),
  )
}

function sortWidgets(widgets: DashboardLayoutWidget[]): DashboardLayoutWidget[] {
  return widgets.slice().sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}

export function DashboardSettingsForm({
  dashboardRefreshIntervalSec,
  dashboardOnlineWindowMin,
  layout,
  catalog,
}: Props) {
  const [state, formAction, pending] = useActionState(
    updateDashboardSettingsAction,
    initialState,
  )
  useNotifySavedOnOk(state, { toastErrors: true })

  const catalogById = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog])
  const [widgets, setWidgets] = useState(() =>
    sortWidgets(buildEditorLayout(layout, catalog).widgets),
  )
  const [refreshSec, setRefreshSec] = useState(dashboardRefreshIntervalSec)
  const [onlineMin, setOnlineMin] = useState(dashboardOnlineWindowMin)
  const [resetFlag, setResetFlag] = useState(false)

  const byGroup = useMemo(() => {
    const map = new Map<DashboardCatalogGroupId, DashboardLayoutWidget[]>()
    for (const group of DASHBOARD_CATALOG_GROUPS) map.set(group.id, [])
    for (const row of widgets) {
      const group = dashboardWidgetCatalogGroup(row.id)
      map.get(group)?.push(row)
    }
    for (const [key, rows] of map) {
      map.set(key, sortWidgets(rows))
    }
    return map
  }, [widgets])

  function setEnabled(id: string, enabledNext: boolean) {
    if (isDashboardWidgetPinned(id) && !enabledNext) return
    setResetFlag(false)
    setWidgets((prev) => {
      const next = prev.map((w) =>
        w.id === id
          ? {
              ...w,
              enabled: isDashboardWidgetPinned(id) ? true : enabledNext,
              order: enabledNext
                ? Math.max(0, ...prev.filter((x) => x.enabled).map((x) => x.order)) + 10
                : w.order,
            }
          : w,
      )
      const enabledRows = sortWidgets(next.filter((w) => w.enabled)).map((w, index) => ({
        ...w,
        order: (index + 1) * 10,
      }))
      return [...enabledRows, ...next.filter((w) => !w.enabled)]
    })
  }

  function resetToDefaults() {
    const defaults = defaultDashboardLayout(
      catalog.map((c) => ({ id: c.id, order: c.order, size: c.size })),
    )
    setWidgets(sortWidgets(defaults.widgets))
    setResetFlag(true)
  }

  const layoutJson = JSON.stringify({ version: 1, widgets })

  return (
    <form action={formAction} className="settings-form settings-form-wide">
      <input type="hidden" name="dashboardLayoutJson" value={layoutJson} />
      <input type="hidden" name="dashboardLayoutReset" value={resetFlag ? '1' : '0'} />

      <div className="page-settings-actions">
        <button type="button" className="gantry-toolbar-btn" disabled={pending} onClick={resetToDefaults}>
          Reset to defaults
        </button>
        <button type="submit" className="gantry-toolbar-btn gantry-toolbar-btn-save" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </button>
      </div>

      <div className="admin-settings-mosaic">
        <fieldset className="settings-fieldset settings-fieldset-wide page-settings-panel">
          <legend>Refresh</legend>
          <p className="settings-hint">
            Soft-refresh for <code>/admin</code> via <code>router.refresh</code>. Online-now uses
            sessions touched within the window.
          </p>
          <label className="settings-field">
            <span>Refresh interval (seconds)</span>
            <input
              type="number"
              name="dashboardRefreshIntervalSec"
              value={refreshSec}
              min={DASHBOARD_REFRESH_INTERVAL_SEC_MIN}
              max={DASHBOARD_REFRESH_INTERVAL_SEC_MAX}
              step={1}
              disabled={pending}
              onChange={(e) => setRefreshSec(Number(e.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>Online window (minutes)</span>
            <input
              type="number"
              name="dashboardOnlineWindowMin"
              value={onlineMin}
              min={DASHBOARD_ONLINE_WINDOW_MIN_MIN}
              max={DASHBOARD_ONLINE_WINDOW_MIN_MAX}
              step={1}
              disabled={pending}
              onChange={(e) => setOnlineMin(Number(e.target.value))}
            />
          </label>
        </fieldset>

        <fieldset className="settings-fieldset settings-fieldset-wide page-settings-panel">
          <legend>Cards</legend>
          <p className="settings-hint">
            Enable or disable catalog cards on <Link href="/admin">Dashboard</Link>. Size, order,
            and hide live on each card’s cog there. Pinned cards stay on.
          </p>
          {DASHBOARD_CATALOG_GROUPS.map((group) => {
            const rows = byGroup.get(group.id) ?? []
            if (rows.length === 0) return null
            return (
              <div key={group.id} className="sf-dashboard-catalog-group">
                <h3 className="sf-dashboard-catalog-group-title">{group.label}</h3>
                <ul className="sf-dashboard-layout-list">
                  {rows.map((row) => {
                    const meta = catalogById.get(row.id)
                    const pinned = isDashboardWidgetPinned(row.id)
                    return (
                      <li key={row.id} className="sf-dashboard-layout-row admin-control-row">
                        <label className="settings-field settings-flag sf-dashboard-layout-enable">
                          <input
                            type="checkbox"
                            checked={row.enabled}
                            disabled={pending || pinned}
                            onChange={(e) => setEnabled(row.id, e.target.checked)}
                            aria-label={`Enable ${meta?.title ?? row.id}`}
                          />
                          <span className="sf-dashboard-layout-title">
                            {meta?.title ?? row.id}
                            {pinned ? ' (pinned)' : ''}
                            {meta && !meta.moduleEnabled ? ' — module off' : ''}
                          </span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </fieldset>
      </div>

      <div className="page-settings-actions">
        <button type="button" className="gantry-toolbar-btn" disabled={pending} onClick={resetToDefaults}>
          Reset to defaults
        </button>
        <button type="submit" className="gantry-toolbar-btn gantry-toolbar-btn-save" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </button>
      </div>

      {state.error ? (
        <p className="admin-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}
