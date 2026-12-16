/**
 * Host shim — client door lives in `@seraxes/module-resources`.
 *
 *   import { RESOURCES_MODULE_ID, runResourcesDoor } from '@/modules/resources/api'
 *
 * Server helpers (listHeldBy / getHomeSummary / listResourceDepots) stay on
 * `@/modules/resources/api.server`.
 * Other packs must call this path only — not the package store or schema.
 */

export { RESOURCES_MODULE_ID, runResourcesDoor } from '@seraxes/module-resources/api'
export type { ResourcesDoorResult } from '@seraxes/module-resources/api'
