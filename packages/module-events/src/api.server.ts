/**
 * product:events server door (boot / Maps / ICS / form hooks / account).
 *
 * Consumer list/create hosting (Social calendars) uses `@/modules/events/api`.
 *
 * `bootEvents` calls `ensureEventsMapCatalog` so Maps can ask for pins, labels,
 * and a roster without importing this pack.
 *
 * Boot also calls `ensureEventsFormHooks` so Form particles on CMS pages still
 * run the event-registration preset, and `ensureEventRegistrationFormSeeded`
 * so the protected definition exists before Forms admin opens (Forms never imports Events).
 *
 *   import { ensureEventsMapCatalog, ensureEventsFormHooks } from './api.server'
 *
 * Calendar download (`/api/events/:id/ics`) uses the same door. The App Router
 * file is a generated shim; the handler lives in `routes/ics-route.ts`.
 *
 * Account doors (Core retention via `loadModuleDoor('events-api-server')`):
 *   exportOwnEventsRecord / hideOwnedEventsContent / purgeOwnEventsRecord
 */

import 'server-only'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import {
  exportOwnEventsRecordFromDb,
  hideOwnedEventsContentInDb,
  purgeOwnEventsRecordFromDb,
} from './account-store'
import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
} from './account'

export { ensureEventsMapCatalog } from './map-catalog'
export { ensureEventsFormHooks } from './form-hooks'
export { ensureEventRegistrationFormSeeded } from './registration-form'
export {
  findEventById,
  findPublishedEventByPublicKey,
  findVenueById,
} from './store'
export { buildEventIcs } from './public/ics'
export {
  viewerPassesEventPassword,
  viewerPassesEventVisibility,
} from './public-access'
export type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  AccountDoorRefuseReason,
  EventsAccountTableName,
} from './account'
export {
  EVENTS_ACCOUNT_TABLE_NAMES,
  EVENTS_ACCOUNT_REGISTRY,
  listRegisteredEventsAccountTables,
  listEventsTablesFromSchemaSource,
  exportOwnEventsRecord as exportOwnEventsRecordPure,
  hideOwnedEventsContent as hideOwnedEventsContentPure,
  purgeOwnEventsRecord as purgeOwnEventsRecordPure,
} from './account'
export {
  exportOwnEventsRecordFromDb,
  hideOwnedEventsContentInDb,
  purgeOwnEventsRecordFromDb,
} from './account-store'

async function eventsEnabled(): Promise<boolean> {
  try {
    const settings = await getSiteSettings()
    return isCatalogModuleEnabled(settings, MODULE_IDS.events)
  } catch {
    return false
  }
}

/**
 * Account download block for this member’s Events rows.
 * Through `loadModuleDoor('events-api-server')`. Null when Events is off or id empty.
 */
export async function exportOwnEventsRecord(
  userId: string,
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  if (!(await eventsEnabled())) return null
  return exportOwnEventsRecordFromDb(id)
}

/**
 * Hide this member’s Events content. Keeps rows; never purges.
 * Through `loadModuleDoor('events-api-server')`. Staff accounts refused.
 */
export async function hideOwnedEventsContent(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  if (!(await eventsEnabled())) return { ok: false, reason: 'disabled' }
  return hideOwnedEventsContentInDb(input)
}

/**
 * Purge this member’s Events rows. Core retention final-delete only.
 * Through `loadModuleDoor('events-api-server')`. Not called by hide.
 */
export async function purgeOwnEventsRecord(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  if (!(await eventsEnabled())) return { ok: false, reason: 'disabled' }
  return purgeOwnEventsRecordFromDb(input)
}
