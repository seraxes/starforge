/**
 * Host shim — door lives in `@starforge/module-events`.
 *
 *   import { listEventsForHost, resolveSocialEventHost } from '@/modules/events/api'
 *
 * Server boot / Maps / ICS stay on `@/modules/events/api.server`.
 * Other packs must call this path only — not the package store or schema.
 */

import 'server-only'

export {
  EVENT_HOST_KINDS,
  SOCIAL_EVENTS_HOST_MODULE,
  buildHostedEventCreateHref,
  buildHostedEventEditHref,
  isEventHostKind,
  parseEventHost,
  resolveSocialEventHost,
  createEvent,
  findEventById,
  listEventsForHost,
  viewerMayAccessEventConversation,
  viewerMayModerateEventConversation,
} from '@starforge/module-events/api'
export type {
  EventHostKind,
  EventHostRef,
  EventRecord,
} from '@starforge/module-events/api'
