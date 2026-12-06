/**
 * Host shim — client door lives in `@starforge/module-profiles`.
 *
 *   import { ProfileEditor } from '@/modules/profiles/api'
 *
 * Server reads stay on `@/modules/profiles/api.server`.
 */

export {
  ProfileEditor,
  AccountNav,
  saveProfileAdminAction,
  setProfileStatusAction,
  PROFILES_ACCOUNT_REGISTRY,
  PROFILES_ACCOUNT_TABLE_NAMES,
  createAccountMemory,
  exportOwnProfilesRecord,
  hideOwnedProfilesContent,
  listRegisteredProfilesAccountTables,
  listSfProfilesTablesFromSchemaSource,
  purgeOwnProfilesRecord,
} from '@starforge/module-profiles/api'
export type {
  AccountNavTab,
  Persona,
  ProfilesActionState,
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  ProfilesAccountBag,
  ProfilesAccountTableName,
} from '@starforge/module-profiles/api'
