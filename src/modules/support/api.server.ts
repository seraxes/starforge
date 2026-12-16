/**
 * Host shim — server door lives in `@seraxes/module-support`.
 *
 *   import {
 *     SUPPORT_MODULE_ID,
 *     runSupportDoor,
 *     openTicket,
 *     listTicketsForSubject,
 *     listOpenTicketsForUser,
 *     getHomeSummary,
 *     canSubscribeSupportChannel,
 *   } from '@/modules/support/api.server'
 *
 * Other packs must call this path only — not the package store or schema.
 */

import 'server-only'

export {
  SUPPORT_MODULE_ID,
  runSupportDoor,
  canSubscribeSupportChannel,
  planHomeSummary,
  planHomeSummaryRows,
  openTicket,
  listTicketsForSubject,
  listOpenTicketsForUser,
  getHomeSummary,
} from '@seraxes/module-support/api.server'
export type {
  SupportDoorResult,
  SupportHomeSummary,
  OpenTicketDoorInput,
  ListTicketsForSubjectInput,
  ListTicketsForSubjectResult,
  ListOpenTicketsForUserInput,
} from '@seraxes/module-support/api.server'
