/**
 * Persisted Dashboard layout (instance-wide on sf_site_settings).
 * Catalog stays manifest contributions; this document only stores enable / order / size.
 */

import type { DashboardWidgetSize } from './types'

export const DASHBOARD_LAYOUT_VERSION = 1 as const

/** Widget ids that cannot be removed in the editor / resolve. */
export const DASHBOARD_PINNED_WIDGET_IDS = ['attention.rail'] as const

export type DashboardLayoutWidget = {
  id: string
  enabled: boolean
  order: number
  sizeOverride?: DashboardWidgetSize
}

export type DashboardLayoutDocument = {
  version: typeof DASHBOARD_LAYOUT_VERSION
  widgets: DashboardLayoutWidget[]
}

export type DashboardCatalogEntry = {
  id: string
  order: number
  size: DashboardWidgetSize | string
}

export function isDashboardWidgetPinned(id: string): boolean {
  return (DASHBOARD_PINNED_WIDGET_IDS as readonly string[]).includes(id)
}

function normalizeSize(raw: unknown): DashboardWidgetSize | undefined {
  if (raw === 'sm' || raw === 'md' || raw === 'lg') return raw
  return undefined
}

/**
 * Parse stored jsonb. Invalid / empty → null (caller treats as “use defaults”).
 */
export function normalizeDashboardLayout(raw: unknown): DashboardLayoutDocument | null {
  if (raw == null) return null
  if (typeof raw !== 'object' || Array.isArray(raw)) return null
  const doc = raw as { version?: unknown; widgets?: unknown }
  if (!Array.isArray(doc.widgets)) return null

  const seen = new Set<string>()
  const widgets: DashboardLayoutWidget[] = []
  for (const entry of doc.widgets) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const row = entry as Record<string, unknown>
    const id = typeof row.id === 'string' ? row.id.trim() : ''
    if (!id || seen.has(id)) continue
    seen.add(id)
    const orderRaw = typeof row.order === 'number' ? row.order : Number(row.order)
    const order = Number.isFinite(orderRaw) ? Math.round(orderRaw) : widgets.length * 10
    const sizeOverride = normalizeSize(row.sizeOverride)
    const enabled =
      isDashboardWidgetPinned(id) ||
      row.enabled === true ||
      row.enabled === 'true' ||
      row.enabled === 1 ||
      row.enabled === '1'
    widgets.push({
      id,
      enabled,
      order,
      ...(sizeOverride ? { sizeOverride } : {}),
    })
  }

  if (widgets.length === 0) return null
  return { version: DASHBOARD_LAYOUT_VERSION, widgets }
}

/** Default layout = every catalog contribution enabled, in manifest order. */
export function defaultDashboardLayout(
  catalog: readonly DashboardCatalogEntry[],
): DashboardLayoutDocument {
  return {
    version: DASHBOARD_LAYOUT_VERSION,
    widgets: catalog.map((entry, index) => ({
      id: entry.id,
      enabled: true,
      order: entry.order ?? index * 10,
    })),
  }
}

/**
 * Merge catalog + stored layout for the editor / resolve.
 * - Unknown layout ids are dropped.
 * - New catalog widgets missing from layout are appended disabled (except when
 *   `layout` is null — then {@link defaultDashboardLayout} applies).
 * - Pinned ids are always enabled.
 */
export function mergeDashboardLayoutWithCatalog(
  layout: DashboardLayoutDocument | null,
  catalog: readonly DashboardCatalogEntry[],
): DashboardLayoutDocument {
  if (!layout) return defaultDashboardLayout(catalog)

  const byId = new Map(layout.widgets.map((w) => [w.id, w]))
  const catalogIds = new Set(catalog.map((c) => c.id))
  const widgets: DashboardLayoutWidget[] = []

  for (const entry of layout.widgets) {
    if (!catalogIds.has(entry.id)) continue
    const pinned = isDashboardWidgetPinned(entry.id)
    widgets.push({
      id: entry.id,
      enabled: pinned ? true : entry.enabled,
      order: entry.order,
      ...(entry.sizeOverride ? { sizeOverride: entry.sizeOverride } : {}),
    })
  }

  let nextOrder =
    widgets.reduce((max, w) => Math.max(max, w.order), 0) + 10
  for (const entry of catalog) {
    if (byId.has(entry.id)) continue
    widgets.push({
      id: entry.id,
      enabled: isDashboardWidgetPinned(entry.id),
      order: nextOrder,
    })
    nextOrder += 10
  }

  return { version: DASHBOARD_LAYOUT_VERSION, widgets }
}

export type ApplyDashboardLayoutInput = {
  id: string
  order: number
  size: DashboardWidgetSize
  /** Present on resolved contributions; keeps null-layout order stable. */
  moduleId?: string
}

/** Manifest order: contribution order, then id, then module id. */
export function compareDashboardWidgetOrder(
  a: { order: number; id: string; moduleId?: string },
  b: { order: number; id: string; moduleId?: string },
): number {
  return (
    a.order - b.order ||
    a.id.localeCompare(b.id) ||
    (a.moduleId ?? '').localeCompare(b.moduleId ?? '')
  )
}

/**
 * Filter to enabled widgets, sort by layout order, apply sizeOverride.
 * When layout is null, returns catalog order with catalog sizes (defaults).
 */
export function applyDashboardLayout<T extends ApplyDashboardLayoutInput>(
  widgets: readonly T[],
  layout: DashboardLayoutDocument | null,
): Array<T & { order: number; size: DashboardWidgetSize }> {
  if (!layout) {
    return widgets
      .slice()
      .sort(compareDashboardWidgetOrder)
      .map((w) => ({ ...w, order: w.order, size: w.size }))
  }

  const merged = mergeDashboardLayoutWithCatalog(
    layout,
    widgets.map((w) => ({ id: w.id, order: w.order, size: w.size })),
  )
  const byId = new Map(widgets.map((w) => [w.id, w]))
  const out: Array<T & { order: number; size: DashboardWidgetSize }> = []

  for (const row of merged.widgets
    .filter((w) => w.enabled)
    .slice()
    .sort(compareDashboardWidgetOrder)) {
    const base = byId.get(row.id)
    if (!base) continue
    out.push({
      ...base,
      order: row.order,
      size: row.sizeOverride ?? base.size,
    })
  }

  return out
}

function sortLayoutWidgets(widgets: readonly DashboardLayoutWidget[]): DashboardLayoutWidget[] {
  return widgets
    .slice()
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}

function reindexEnabledOrder(widgets: DashboardLayoutWidget[]): DashboardLayoutWidget[] {
  const enabled = sortLayoutWidgets(widgets.filter((w) => w.enabled)).map((w, index) => ({
    ...w,
    order: (index + 1) * 10,
  }))
  const disabled = widgets.filter((w) => !w.enabled)
  return [...enabled, ...disabled]
}

export type DashboardLayoutCardMutation =
  | { type: 'setSize'; widgetId: string; size: DashboardWidgetSize | null }
  | { type: 'move'; widgetId: string; direction: -1 | 1 }
  | { type: 'hide'; widgetId: string }

/**
 * Apply one card-cog mutation to a merged layout document.
 * Returns null when the mutation is a no-op (unknown id, pinned hide, move past edge).
 */
export function mutateDashboardLayoutCard(
  layout: DashboardLayoutDocument,
  catalog: readonly DashboardCatalogEntry[],
  mutation: DashboardLayoutCardMutation,
): DashboardLayoutDocument | null {
  const merged = mergeDashboardLayoutWithCatalog(layout, catalog)
  const catalogById = new Map(catalog.map((c) => [c.id, c]))
  const target = merged.widgets.find((w) => w.id === mutation.widgetId)
  if (!target) return null

  if (mutation.type === 'hide') {
    if (isDashboardWidgetPinned(mutation.widgetId)) return null
    if (!target.enabled) return null
    const widgets = merged.widgets.map((w) =>
      w.id === mutation.widgetId ? { ...w, enabled: false } : w,
    )
    return {
      version: DASHBOARD_LAYOUT_VERSION,
      widgets: reindexEnabledOrder(widgets),
    }
  }

  if (mutation.type === 'setSize') {
    const catalogSize = catalogById.get(mutation.widgetId)?.size
    const nextSize =
      mutation.size == null ||
      (typeof catalogSize === 'string' && mutation.size === catalogSize)
        ? undefined
        : mutation.size
    if ((target.sizeOverride ?? undefined) === nextSize) return null
    const widgets = merged.widgets.map((w) => {
      if (w.id !== mutation.widgetId) return w
      if (!nextSize) {
        const { sizeOverride: _drop, ...rest } = w
        return rest
      }
      return { ...w, sizeOverride: nextSize }
    })
    return { version: DASHBOARD_LAYOUT_VERSION, widgets }
  }

  // move among enabled only
  if (!target.enabled) return null
  const enabled = sortLayoutWidgets(merged.widgets.filter((w) => w.enabled))
  const at = enabled.findIndex((w) => w.id === mutation.widgetId)
  const swap = at + mutation.direction
  if (at < 0 || swap < 0 || swap >= enabled.length) return null
  const nextEnabled = enabled.slice()
  ;[nextEnabled[at], nextEnabled[swap]] = [nextEnabled[swap]!, nextEnabled[at]!]
  const reordered = nextEnabled.map((w, index) => ({ ...w, order: (index + 1) * 10 }))
  const disabled = merged.widgets.filter((w) => !w.enabled)
  return {
    version: DASHBOARD_LAYOUT_VERSION,
    widgets: [...reordered, ...disabled],
  }
}

/** True when layout matches catalog defaults (all enabled, catalog order, no sizeOverride). */
export function dashboardLayoutMatchesDefaults(
  layout: DashboardLayoutDocument,
  catalog: readonly DashboardCatalogEntry[],
): boolean {
  const defaults = defaultDashboardLayout(catalog)
  if (layout.widgets.length !== defaults.widgets.length) return false
  const sorted = sortLayoutWidgets(layout.widgets)
  const sortedDefaults = sortLayoutWidgets(defaults.widgets)
  return sorted.every((w, i) => {
    const d = sortedDefaults[i]
    return (
      d != null &&
      w.id === d.id &&
      w.enabled === true &&
      w.order === d.order &&
      !w.sizeOverride
    )
  })
}
