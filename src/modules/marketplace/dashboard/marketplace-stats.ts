/**
 * Host shim — dashboard stats live in `@starforge/module-marketplace`.
 */
export {
  MARKETPLACE_DASHBOARD_ROWS,
  loadMarketplaceListingsStats,
  countMarketplaceListingsStats,
  emptyMarketplaceListingsCounts,
  marketplaceListingsByKeyFromResult,
  MARKETPLACE_NEW_7D_MS,
} from '@starforge/module-marketplace/dashboard/marketplace-stats'
export type {
  MarketplaceListingsKey,
  MarketplaceListingsStats,
} from '@starforge/module-marketplace/dashboard/marketplace-stats'
