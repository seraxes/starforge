import React from 'react'

import { adminDashboardWidgetLoaders } from '@/generated/module-registry.server'

import { DashboardCardOptions } from './DashboardCardOptions'
import { isDashboardWidgetPinned } from './layout-document'
import { placeDashboardInsight } from './layout'
import type { ResolvedDashboardWidget } from './types'
import { DashboardSoftPlaceholder } from './widgets/DashboardSoftPlaceholder'

async function softLoadWidget(
  moduleId: string,
  id: string,
): Promise<React.ComponentType<Record<string, never>> | null> {
  const entry = adminDashboardWidgetLoaders.find(
    (row) => row.moduleId === moduleId && row.id === id,
  )
  if (!entry) return null
  try {
    const loaded = await entry.load()
    return loaded as React.ComponentType<Record<string, never>>
  } catch (error) {
    console.error(`[dashboard] widget load failed ${moduleId}/${id}`, error)
    return null
  }
}

/** Page Settings mosaic language — wide tiles span both columns. */
function panelClass(widget: ResolvedDashboardWidget): string {
  const hero = widget.id === 'users.strip' ? ' sf-dashboard-card-hero' : ''
  if (widget.size === 'lg') {
    return `page-settings-panel page-settings-panel-wide sf-dashboard-card sf-dashboard-card-lg${hero}`
  }
  if (widget.size === 'sm') {
    return `page-settings-panel sf-dashboard-card sf-dashboard-card-sm${hero}`
  }
  return `page-settings-panel sf-dashboard-card sf-dashboard-card-md${hero}`
}

function WidgetShell(props: {
  widget: ResolvedDashboardWidget
  canEditLayout: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  children: React.ReactNode
}) {
  const { widget, canEditLayout, canMoveUp, canMoveDown, children } = props
  const pinned = widget.pinned === true || isDashboardWidgetPinned(widget.id)
  return (
    <article
      className={panelClass(widget)}
      data-widget={`${widget.moduleId}:${widget.id}`}
      data-module-enabled={widget.moduleEnabled ? 'true' : 'false'}
    >
      <header className="page-settings-panel-head sf-dashboard-card-head">
        <h3>{widget.title}</h3>
        {canEditLayout ? (
          <DashboardCardOptions
            widgetId={widget.id}
            title={widget.title}
            size={widget.size}
            pinned={pinned}
            canMoveUp={canMoveUp}
            canMoveDown={canMoveDown}
          />
        ) : null}
      </header>
      <div className="page-settings-panel-body sf-dashboard-card-body">{children}</div>
    </article>
  )
}

async function softRenderWidget(
  Widget: React.ComponentType<Record<string, never>>,
  moduleId: string,
  id: string,
): Promise<React.ReactNode> {
  try {
    // Invoke as a function so async Server Component throws are catchable
    // (JSX `<Widget />` would surface the rejection to the page boundary).
    const node = await Promise.resolve(
      (Widget as unknown as () => React.ReactNode | Promise<React.ReactNode>)(),
    )
    return node
  } catch (error) {
    console.error(`[dashboard] widget render failed ${moduleId}/${id}`, error)
    return <p className="sf-dashboard-soft-fail">—</p>
  }
}

/** One contributed card — soft-fail so a broken pack cannot blank the page. */
export async function DashboardWidgetCard(props: {
  widget: ResolvedDashboardWidget
  canEditLayout?: boolean
  canMoveUp?: boolean
  canMoveDown?: boolean
}) {
  const {
    widget,
    canEditLayout = false,
    canMoveUp = false,
    canMoveDown = false,
  } = props

  if (!widget.moduleEnabled) {
    return (
      <WidgetShell
        widget={widget}
        canEditLayout={canEditLayout}
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
      >
        <DashboardSoftPlaceholder
          status="module-disabled"
          hint="Enable this module under Settings → Modules to activate the card."
        />
      </WidgetShell>
    )
  }

  const Widget = await softLoadWidget(widget.moduleId, widget.id)

  if (!Widget) {
    return (
      <WidgetShell
        widget={widget}
        canEditLayout={canEditLayout}
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
      >
        <DashboardSoftPlaceholder status="soft-fail" />
      </WidgetShell>
    )
  }

  const body = await softRenderWidget(Widget, widget.moduleId, widget.id)

  return (
    <WidgetShell
      widget={widget}
      canEditLayout={canEditLayout}
      canMoveUp={canMoveUp}
      canMoveDown={canMoveDown}
    >
      {body}
    </WidgetShell>
  )
}

function renderWidgetCards(
  widgets: readonly ResolvedDashboardWidget[],
  canEditLayout: boolean,
  orderIndex: ReadonlyMap<string, number>,
  orderCount: number,
) {
  return widgets.map((widget) => {
    const index = orderIndex.get(widget.id) ?? 0
    return (
      <DashboardWidgetCard
        key={`${widget.moduleId}:${widget.id}`}
        widget={widget}
        canEditLayout={canEditLayout}
        canMoveUp={canEditLayout && index > 0}
        canMoveDown={canEditLayout && index < orderCount - 1}
      />
    )
  })
}

/** Grid of resolved widgets (Page Settings mosaic language). */
export function DashboardWidgetGrid(props: {
  widgets: ResolvedDashboardWidget[]
  canEditLayout?: boolean
  children?: React.ReactNode
}) {
  const { widgets, canEditLayout = false, children } = props
  if (widgets.length === 0 && !children) return null
  // placeDashboardInsight is a no-op pass-through (size no longer relocates cards).
  const placed = placeDashboardInsight(widgets)
  const orderIndex = new Map(widgets.map((w, i) => [w.id, i]))
  const orderCount = widgets.length
  return (
    <div className="admin-settings-mosaic sf-dashboard-grid">
      {children}
      {renderWidgetCards(placed.before, canEditLayout, orderIndex, orderCount)}
    </div>
  )
}
