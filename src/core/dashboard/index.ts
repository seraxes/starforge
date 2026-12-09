export {
  CORE_ADMIN_BASE,
  CORE_ADMIN_ROOT,
  PAYLOAD_ADMIN_BASE,
  PAYLOAD_ADMIN_ROOT,
  coreAdminPath,
  isCoreDashboardPath,
} from '@/core/admin-paths'
export {
  dashboardAreaToAclKey,
  listDashboardCatalogEntries,
  resolveDashboardWidgets,
  resolveEnabledDashboardModuleIds,
} from './resolve'
export type { ResolveDashboardWidgetsOptions } from './resolve'
export {
  DASHBOARD_LAYOUT_VERSION,
  DASHBOARD_PINNED_WIDGET_IDS,
  applyDashboardLayout,
  dashboardLayoutMatchesDefaults,
  defaultDashboardLayout,
  isDashboardWidgetPinned,
  mergeDashboardLayoutWithCatalog,
  mutateDashboardLayoutCard,
  normalizeDashboardLayout,
} from './layout-document'
export type {
  DashboardCatalogEntry,
  DashboardLayoutCardMutation,
  DashboardLayoutDocument,
  DashboardLayoutWidget,
} from './layout-document'
export {
  DASHBOARD_CATALOG_GROUPS,
  dashboardWidgetCatalogGroup,
  dashboardWidgetCatalogGroupLabel,
} from './catalog-groups'
export type { DashboardCatalogGroup, DashboardCatalogGroupId } from './catalog-groups'
export { DashboardWidgetCard, DashboardWidgetGrid } from './host'
export { DashboardCardFooter } from './DashboardCardFooter'
export type { DashboardCardFooterProps } from './DashboardCardFooter'
export {
  dashboardRefreshIntervalMs,
  formatDashboardRefreshedAt,
  shouldRefreshOnBecomeVisible,
} from './soft-refresh'
export type {
  DashboardStatsResult,
  DashboardWidgetSize,
  LatestUserRow,
  LatestUsersStats,
  ResolvedDashboardWidget,
  UsersStripStats,
} from './types'
export {
  countOnlineUsers,
  loadLatestUsersStats,
  loadUsersStripStats,
} from './widgets/users-stats'
export { LATEST_USERS_LIMIT, NEW_USER_WINDOW_DAYS } from './widgets/users-metric-windows'
export {
  DashboardSoftPlaceholder,
  type DashboardSoftPlaceholderStatus,
} from './widgets/DashboardSoftPlaceholder'
