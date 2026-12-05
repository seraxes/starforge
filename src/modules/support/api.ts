/**
 * product:support public door (client-safe surface).
 *
 *   import { SUPPORT_MODULE_ID, runSupportDoor } from '@/modules/support/api'
 *
 * Server helpers (openTicket / listTicketsForSubject / listOpenTicketsForUser /
 * getHomeSummary) stay on `@/modules/support/api.server`.
 */

export { SUPPORT_MODULE_ID } from './ids'
export { runSupportDoor } from './door'
export type { SupportDoorResult } from './door'
