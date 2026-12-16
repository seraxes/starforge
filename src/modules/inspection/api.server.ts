/**
 * Host shim — server door lives in `@seraxes/module-inspection`.
 *
 *   import {
 *     INSPECTION_MODULE_ID,
 *     runInspectionDoor,
 *     listRunsForSubject,
 *     getHomeSummary,
 *   } from '@/modules/inspection/api.server'
 *
 * Other packs must call this path only — not the package store or schema.
 */

import 'server-only'

export {
  INSPECTION_MODULE_ID,
  runInspectionDoor,
  collectKnownSubjectKinds,
  planInspectionHomeSummary,
  planListRunsForSubject,
  listRunsForSubject,
  getHomeSummary,
} from '@seraxes/module-inspection/api.server'
export type {
  InspectionDoorResult,
  InspectionHomeSummary,
  ListRunsForSubjectInput,
  ListRunsForSubjectResult,
} from '@seraxes/module-inspection/api.server'
