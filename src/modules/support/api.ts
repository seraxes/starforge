/**
 * Host shim — client door lives in `@seraxes/module-support`.
 *
 *   import { SUPPORT_MODULE_ID, runSupportDoor } from '@/modules/support/api'
 *
 * Server helpers (openTicket / listTicketsForSubject / listOpenTicketsForUser /
 * getHomeSummary) stay on `@/modules/support/api.server`.
 * Other packs must call this path only — not the package store or schema.
 */

export { SUPPORT_MODULE_ID, runSupportDoor } from '@seraxes/module-support/api'
export type { SupportDoorResult } from '@seraxes/module-support/api'
