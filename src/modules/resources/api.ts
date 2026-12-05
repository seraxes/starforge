/**
 * product:resources public door (client-safe surface).
 *
 *   import { RESOURCES_MODULE_ID, runResourcesDoor } from '@/modules/resources/api'
 *
 * Server helpers (listHeldBy / getHomeSummary / listResourceDepots) stay on
 * `@/modules/resources/api.server`. A client file must not import the server door.
 */

export { RESOURCES_MODULE_ID } from './ids'
export { runResourcesDoor } from './door'
export type { ResourcesDoorResult } from './door'
