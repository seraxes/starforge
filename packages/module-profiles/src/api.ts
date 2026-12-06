/**
 * product:profiles client door (package).
 *
 * Host callers use `@/modules/profiles/api`. Server reads / writes stay on
 * `@/modules/profiles/api.server` → `./api.server`. This file does not import
 * `server-only`. Admin account pages pass `saveProfileAdminAction` /
 * `setProfileStatusAction` into client editors from a Server Component.
 *
 * Pure account doors (in-memory / unit tests) live here; DB paths stay on api.server.
 */

export { ProfileEditor } from './components/ProfileEditor'
export { AccountNav } from './public/AccountNav'
export type { AccountNavTab } from './public/AccountNav'
export { saveProfileAdminAction, setProfileStatusAction } from './actions'
export type { Persona, ProfilesActionState } from './types'
export {
  PROFILES_ACCOUNT_REGISTRY,
  PROFILES_ACCOUNT_TABLE_NAMES,
  createAccountMemory,
  exportOwnProfilesRecord,
  hideOwnedProfilesContent,
  listRegisteredProfilesAccountTables,
  listSfProfilesTablesFromSchemaSource,
  purgeOwnProfilesRecord,
} from './account'
export type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  ProfilesAccountBag,
  ProfilesAccountTableName,
} from './account'
