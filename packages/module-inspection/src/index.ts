/**
 * @seraxes/module-inspection — optional Inspection pack.
 * Schema stays in the host (`src/modules/inspection/schema.ts`).
 * Door stays `inspection-api`: listRunsForSubject, getHomeSummary.
 * No Fleet, Forms, or Support import.
 */

export { INSPECTION_MODULE_ID } from './ids'
export { runInspectionDoor } from './door'
export type { InspectionDoorResult } from './door'
