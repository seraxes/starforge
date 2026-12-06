/**
 * @starforge/module-social — optional Social pack.
 * Schema stays in the host (`src/modules/social/schema.ts`). Media, Forms,
 * the rich editor, and Email Manager stay in the core tree behind their public
 * doors. Profiles, Events, and Subscriptions are packages reached only through
 * `@/modules/profiles/api.server`, `@/modules/events/api`, and
 * `@/modules/subscriptions/api`. Never call `getMailer()`. Message packs stay
 * under `src/modules/social/messages` for codegen. Social particles
 * (friends, groups, pages, albums, stories, header, intro, member-friends,
 * member-albums) ship in this package — not extra packages.
 */

export { SOCIAL_MODULE_ID } from './ids'
export { runSocialDoor } from './door'
export type { SocialDoorResult } from './door'
