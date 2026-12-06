/**
 * Host shim — server door lives in `@starforge/module-profiles`.
 *
 * Callers (Events, Marketplace, Social, Search, …) import
 * `@/modules/profiles/api.server` only. Do not import the package store or schema.
 */

import 'server-only'

export {
  ensureProfile,
  listProfileDirectory,
  searchPublicPersonas,
  ensureProfileFormSeeded,
  buildEditorModel,
  loadProfilesModuleSettings,
  saveProfileAdminAction,
  setProfileStatusAction,
  PROFILES_ACCOUNT_TABLE_NAMES,
  PROFILES_ACCOUNT_REGISTRY,
  listRegisteredProfilesAccountTables,
  listSfProfilesTablesFromSchemaSource,
  exportOwnProfilesRecordPure,
  hideOwnedProfilesContentPure,
  purgeOwnProfilesRecordPure,
  exportOwnProfilesRecordFromDb,
  hideOwnedProfilesContentInDb,
  purgeOwnProfilesRecordFromDb,
  personaMediaSrc,
  relationFor,
  isProfilesModuleEnabled,
  getPersonas,
  getPersona,
  getPersonaByHandle,
  getAgeYearsForEligibility,
  getOwnProfileContact,
  exportOwnProfileRecord,
  fillMissingProfileContact,
  exportOwnProfilesRecord,
  hideOwnedProfilesContent,
  purgeOwnProfilesRecord,
  VISIBILITY_LABELS,
  VISIBILITY_SCOPES,
  PublicProfile,
} from '@starforge/module-profiles/api.server'
export type {
  PublicPersonaSearchHit,
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  AccountDoorRefuseReason,
  ProfilesAccountTableName,
  Persona,
  ProfileStatus,
  ViewerRelation,
  VisibilityScope,
} from '@starforge/module-profiles/api.server'
