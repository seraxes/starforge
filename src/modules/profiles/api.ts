/**
 * Host shim — client door lives in `@seraxes/module-profiles`.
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
} from '@seraxes/module-profiles/api'
export type {
  AccountNavTab,
  Persona,
  ProfilesActionState,
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  ProfilesAccountBag,
  ProfilesAccountTableName,
} from '@seraxes/module-profiles/api'
