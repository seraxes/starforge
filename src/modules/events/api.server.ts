/**
 * Host shim — server door lives in `@seraxes/module-events`.
 *
 *   import { ensureEventsMapCatalog, ensureEventsFormHooks } from '@/modules/events/api.server'
 *
 * Re-export the installed package. Core Update keeps the pinned Events version,
 * so a named import of a newer export fails the build.
 *
 * Account doors: exportOwnEventsRecord / hideOwnedEventsContent / purgeOwnEventsRecord
 * on `events-api-server` (`loadModuleDoor`).
 */

import 'server-only'

export * from '@seraxes/module-events/api.server'
export type * from '@seraxes/module-events/api.server'
