/**
 * Host shim — door lives in `@seraxes/module-marketplace`.
 *
 *   import { MARKETPLACE_MODULE_ID, runMarketplaceDoor } from '@/modules/marketplace/api'
 *
 * Server reads stay on `@/modules/marketplace/api.server`.
 * Other packs must call this path only — not the package store or schema.
 */

export {
  MARKETPLACE_MODULE_ID,
  runMarketplaceDoor,
} from '@seraxes/module-marketplace/api'
export type { MarketplaceDoorResult } from '@seraxes/module-marketplace/api'
