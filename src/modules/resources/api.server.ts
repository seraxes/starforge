/**
 * Host shim — server door lives in `@seraxes/module-resources`.
 *
 *   import {
 *     RESOURCES_MODULE_ID,
 *     runResourcesDoor,
 *     listHeldBy,
 *     getHomeSummary,
 *     listResourceDepots,
 *   } from '@/modules/resources/api.server'
 *
 * Other packs must call this path only — not the package store or schema.
 */

import 'server-only'

export {
  RESOURCES_MODULE_ID,
  runResourcesDoor,
  planResourcesHomeSummary,
  listHeldBy,
  getHomeSummary,
  listResourceDepots,
} from '@seraxes/module-resources/api.server'
export type {
  ResourcesDoorResult,
  ResourcesHomeSummary,
  ListHeldByInput,
} from '@seraxes/module-resources/api.server'
