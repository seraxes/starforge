/**
 * @starforge/module-events — optional Events pack.
 * Schema stays in the host (`src/modules/events/schema.ts`). Forms, Media,
 * and the rich editor stay in the core tree behind their public doors.
 * Payments, Profiles, and Maps are packages reached only through
 * `@/modules/payments/api`, `@/modules/profiles/api.server`, and
 * `@/modules/maps/api`. Social stays behind its public door. Never call
 * `getMailer()`. Message packs stay under `src/modules/events/messages`
 * for codegen. Event particles (list, upcoming, calendar, featured,
 * mini-calendar, detail, countdown) ship in this package — not extra packages.
 */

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
} from './api'
export type { EventHostKind, EventHostRef, EventRecord } from './api'
