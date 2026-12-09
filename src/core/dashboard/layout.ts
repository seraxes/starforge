import type { DashboardWidgetSize } from './types'

type InsightWidget = {
  id: string
  order: number
  size: DashboardWidgetSize | string
}

/**
 * Dashboard card placement.
 *
 * With editable size on the card cog, `sm` must not yank a card into a shared
 * “insights” band (that made Marketplace jump under Users or to the bottom).
 * Layout order from resolve is sacred; size only drives CSS span.
 *
 * Kept as a named helper so callers / tests stay stable — returns every widget
 * in `before` in the given order.
 */
export function placeDashboardInsight<T extends InsightWidget>(
  widgets: readonly T[],
): { before: T[]; insight: T[]; after: T[] } {
  return { before: [...widgets], insight: [], after: [] }
}
