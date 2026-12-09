/**
 * Core catalog groups for the Dashboard Customize picker.
 * Packs may later self-describe via manifest `group`; until then this map wins.
 */

export type DashboardCatalogGroupId =
  | 'core'
  | 'audience'
  | 'content'
  | 'commerce'
  | 'other'

export type DashboardCatalogGroup = {
  id: DashboardCatalogGroupId
  label: string
}

export const DASHBOARD_CATALOG_GROUPS: readonly DashboardCatalogGroup[] = [
  { id: 'core', label: 'Core' },
  { id: 'audience', label: 'Audience' },
  { id: 'content', label: 'Content' },
  { id: 'commerce', label: 'Commerce' },
  { id: 'other', label: 'Other' },
] as const

const GROUP_BY_WIDGET_ID: Readonly<Record<string, DashboardCatalogGroupId>> = {
  'attention.rail': 'core',
  'host.pulse': 'core',
  'system.health': 'core',
  'modules.summary': 'core',
  'chrome.posture': 'core',
  'security.posture': 'core',
  'performance.glance': 'core',
  'users.strip': 'audience',
  'users.latest': 'audience',
  'media.counts': 'content',
  'media.trend': 'content',
  'forms.submissions': 'content',
  'forms.trend': 'content',
  'email.sent': 'content',
  'email.trend': 'content',
  'events.upcoming': 'content',
  'payments.sales': 'commerce',
  'marketplace.listings': 'commerce',
}

export function dashboardWidgetCatalogGroup(widgetId: string): DashboardCatalogGroupId {
  return GROUP_BY_WIDGET_ID[widgetId] ?? 'other'
}

export function dashboardWidgetCatalogGroupLabel(widgetId: string): string {
  const id = dashboardWidgetCatalogGroup(widgetId)
  return DASHBOARD_CATALOG_GROUPS.find((g) => g.id === id)?.label ?? 'Other'
}
