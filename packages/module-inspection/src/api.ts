/**
 * product:inspection public door (client-safe surface).
 *
 *   import { INSPECTION_MODULE_ID, runInspectionDoor } from '@/modules/inspection/api'
 *
 * Server helpers (listRunsForSubject / getHomeSummary) stay on
 * `@/modules/inspection/api.server`. A client file must not import the server door.
 */

export { INSPECTION_MODULE_ID } from './ids'
export { runInspectionDoor } from './door'
export type { InspectionDoorResult } from './door'
