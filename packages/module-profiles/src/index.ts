/**
 * @starforge/module-profiles — optional Profiles pack.
 * Schema stays in the host (`src/modules/profiles/schema.ts`). Media and Forms
 * stay in the core tree (`requires` only). Message packs stay under
 * `src/modules/profiles/messages` for codegen.
 */

export { ProfileEditor } from './components/ProfileEditor'
export { AccountNav, type AccountNavTab } from './public/AccountNav'
export { PublicProfile } from './public/PublicProfile'
export type { Persona, ProfilesActionState } from './types'
