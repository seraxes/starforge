/**
 * Host shim — server door lives in `@seraxes/module-events`.
 *
 *   import { ensureEventsMapCatalog, ensureEventsFormHooks } from '@/modules/events/api.server'
 */

import 'server-only'

export {
  ensureEventsMapCatalog,
  ensureEventsFormHooks,
  ensureEventRegistrationFormSeeded,
  findEventById,
  findPublishedEventByPublicKey,
  findVenueById,
  buildEventIcs,
  viewerPassesEventPassword,
  viewerPassesEventVisibility,
} from '@seraxes/module-events/api.server'
