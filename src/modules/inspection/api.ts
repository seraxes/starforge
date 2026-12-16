/**
 * Host shim — client door lives in `@seraxes/module-inspection`.
 *
 *   import { INSPECTION_MODULE_ID, runInspectionDoor } from '@/modules/inspection/api'
 *
 * Server helpers (listRunsForSubject / getHomeSummary) stay on
 * `@/modules/inspection/api.server`.
 * Other packs must call this path only — not the package store or schema.
 */

export { INSPECTION_MODULE_ID, runInspectionDoor } from '@seraxes/module-inspection/api'
export type { InspectionDoorResult } from '@seraxes/module-inspection/api'
