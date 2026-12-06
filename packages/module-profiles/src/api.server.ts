/**
 * product:profiles server door (package).
 *
 * Host callers use `@/modules/profiles/api.server`. Events, Marketplace, Social,
 * Search … store a `userId` and resolve identity here at render time. Never copy
 * names / avatars into your own tables and never re-check privacy — `Persona` is
 * already projected for the viewer.
 *
 *   import { getPersonas } from '@/modules/profiles/api.server'
 *   const personas = await getPersonas(registrations.map((r) => r.userId), viewer)
 *
 * Works when the Profiles module is **off** or a user has no profile yet: you get
 * a minimal fallback Persona (account name, no handle) instead of an error.
 *
 * Account doors (Core retention via `loadModuleDoor('profiles-api-server')`):
 *   exportOwnProfilesRecord / hideOwnedProfilesContent / purgeOwnProfilesRecord
 */

import 'server-only'

import { eq, inArray } from 'drizzle-orm'

import type { AccessViewer } from '@/core/acl/types'
import { db, sfUsers } from '@/core/db'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { DEFAULT_IMAGE_FRAME } from '@/modules/media/api.server'

import {
  exportOwnProfilesRecordFromDb,
  hideOwnedProfilesContentInDb,
  purgeOwnProfilesRecordFromDb,
} from './account-store'
import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
} from './account'
import { ageYears } from './fields'
import { fallbackPersona, projectPersona } from './privacy'
import {
  ensureProfile,
  fillMissingProfileContact,
  getProfileByHandle,
  getProfileByUserId,
  getProfilesByUserIds,
  listProfileDirectory,
  searchPublicPersonas,
  type PublicPersonaSearchHit,
} from './store'
import { loadProfilesModuleSettings } from './settings.server'
import type { Persona, ProfileRecord, ViewerRelation } from './types'

export { ensureProfile, listProfileDirectory, searchPublicPersonas }
export type { PublicPersonaSearchHit }
export { ensureProfileFormSeeded } from './profile-form'
export { buildEditorModel } from './form'
export { loadProfilesModuleSettings }
export { saveProfileAdminAction, setProfileStatusAction } from './actions'

export type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  AccountDoorRefuseReason,
  ProfilesAccountTableName,
} from './account'
export {
  PROFILES_ACCOUNT_TABLE_NAMES,
  PROFILES_ACCOUNT_REGISTRY,
  listRegisteredProfilesAccountTables,
  listSfProfilesTablesFromSchemaSource,
  exportOwnProfilesRecord as exportOwnProfilesRecordPure,
  hideOwnedProfilesContent as hideOwnedProfilesContentPure,
  purgeOwnProfilesRecord as purgeOwnProfilesRecordPure,
} from './account'
export {
  exportOwnProfilesRecordFromDb,
  hideOwnedProfilesContentInDb,
  purgeOwnProfilesRecordFromDb,
} from './account-store'

export type {
  Persona,
  ProfileStatus,
  ViewerRelation,
} from './types'
export { VISIBILITY_LABELS, VISIBILITY_SCOPES, type VisibilityScope } from './fields'
export { PublicProfile } from './public/PublicProfile'

const MAX_BATCH = 200

/** Avatar / cover URL for a Persona media id (public redirect route). */
export function personaMediaSrc(mediaId: string | null | undefined): string {
  const id = (mediaId ?? '').trim()
  // Original (not square thumbnail) so FramedImage pan/zoom keeps full standing photos.
  return id ? `/api/media/${encodeURIComponent(id)}?variant=original` : ''
}

/** Relationship between the viewer and a profile owner (`friend` arrives with Social). */
export function relationFor(viewer: AccessViewer, ownerUserId: string): ViewerRelation {
  if (viewer.userId && viewer.userId === ownerUserId) return 'self'
  if (viewer.isAppAdmin) return 'admin'
  if (viewer.isRegistered) return 'registered'
  return 'anonymous'
}

export async function isProfilesModuleEnabled(): Promise<boolean> {
  const settings = await getSiteSettings()
  return isCatalogModuleEnabled(settings, MODULE_IDS.profiles)
}

/**
 * Resolve Personas for a list of users, preserving input order (duplicates collapse).
 * Missing profile rows are provisioned lazily so every member ends up with a handle.
 * Hidden profiles resolve to a minimal Persona (name + avatar only).
 */
export async function getPersonas(
  userIds: string[],
  viewer: AccessViewer,
  options?: { provision?: boolean },
): Promise<Map<string, Persona>> {
  const ids = [...new Set(userIds.map((i) => i.trim()).filter(Boolean))].slice(0, MAX_BATCH)
  const out = new Map<string, Persona>()
  if (ids.length === 0) return out

  const users = await db
    .select({ id: sfUsers.id, name: sfUsers.name, hiddenAt: sfUsers.hiddenAt })
    .from(sfUsers)
    .where(inArray(sfUsers.id, ids))
  const nameById = new Map(users.map((u) => [u.id, u.name] as const))
  const retentionHidden = new Set(
    users.filter((u) => u.hiddenAt != null).map((u) => u.id),
  )

  const enabled = await isProfilesModuleEnabled()
  if (!enabled) {
    for (const id of ids) {
      if (!nameById.has(id)) continue
      const relation = relationFor(viewer, id)
      // Core retention clock — public pages treat the account as absent.
      if (retentionHidden.has(id) && relation !== 'self' && relation !== 'admin') {
        continue
      }
      out.set(
        id,
        fallbackPersona({
          userId: id,
          name: nameById.get(id) ?? '',
          isSelf: viewer.userId === id,
          avatarFrame: DEFAULT_IMAGE_FRAME,
        }),
      )
    }
    return out
  }

  const [{ settings }, profiles] = await Promise.all([
    loadProfilesModuleSettings(),
    getProfilesByUserIds(ids),
  ])

  if (options?.provision !== false) {
    for (const id of ids) {
      if (profiles.has(id) || !nameById.has(id)) continue
      const created = await ensureProfile(id)
      if (created) profiles.set(id, created)
    }
  }

  for (const id of ids) {
    const name = nameById.get(id)
    if (name == null) continue
    const relation = relationFor(viewer, id)
    // Core retention clock — public pages treat the account as absent.
    if (retentionHidden.has(id) && relation !== 'self' && relation !== 'admin') {
      continue
    }
    const profile = profiles.get(id)
    if (!profile) {
      out.set(
        id,
        fallbackPersona({
          userId: id,
          name,
          isSelf: viewer.userId === id,
          avatarFrame: DEFAULT_IMAGE_FRAME,
        }),
      )
      continue
    }
    if (profile.status === 'hidden' && relation !== 'self' && relation !== 'admin') {
      out.set(id, {
        ...fallbackPersona({
          userId: id,
          name: profile.displayName || name,
          avatarFrame: DEFAULT_IMAGE_FRAME,
        }),
        avatarMediaId: profile.avatarMediaId,
        avatarFrame: profile.avatarFrame,
      })
      continue
    }
    out.set(id, projectPersona(profile, relation, settings, { fallbackName: name }))
  }
  return out
}

export async function getPersona(
  userId: string,
  viewer: AccessViewer,
): Promise<Persona | null> {
  const map = await getPersonas([userId], viewer)
  return map.get(userId.trim()) ?? null
}

/**
 * Resolve a public profile page by handle.
 * Returns the stored record too (for the owner / admin editor shortcuts) —
 * callers must only render the `persona`.
 */
export async function getPersonaByHandle(
  handle: string,
  viewer: AccessViewer,
): Promise<{ persona: Persona; record: ProfileRecord; createdAt: Date } | null> {
  if (!(await isProfilesModuleEnabled())) return null
  const record = await getProfileByHandle(handle)
  if (!record) return null
  const relation = relationFor(viewer, record.userId)
  const privileged = relation === 'self' || relation === 'admin'
  if (record.status === 'hidden' && !privileged) return null

  const { settings } = await loadProfilesModuleSettings()
  if (settings.profilePagesVisibility === 'registered' && relation === 'anonymous') {
    return null
  }
  const users = await db
    .select({
      name: sfUsers.name,
      createdAt: sfUsers.createdAt,
      hiddenAt: sfUsers.hiddenAt,
    })
    .from(sfUsers)
    .where(eq(sfUsers.id, record.userId))
    .limit(1)
  const user = users[0]
  if (!user) return null
  // Core retention clock — public profile pages treat the account as absent.
  if (user.hiddenAt != null && !privileged) return null
  return {
    persona: projectPersona(record, relation, settings, { fallbackName: user.name }),
    record,
    createdAt: user.createdAt,
  }
}

/**
 * Whole years of age for **server-side eligibility checks** (18+ events, age-gated
 * listings). Ignores display privacy by design — never return this to a client.
 * Null when the member has not provided a date of birth.
 */
export async function getAgeYearsForEligibility(userId: string): Promise<number | null> {
  const id = userId.trim()
  if (!id) return null
  const profiles = await getProfilesByUserIds([id])
  const birth = profiles.get(id)?.birthDate
  return birth ? ageYears(birth) : null
}

/** Owner contact for autofill / one-click (never for other viewers). */
export async function getOwnProfileContact(userId: string): Promise<{
  displayName: string
  phone: string
} | null> {
  const id = userId.trim()
  if (!id) return null
  if (!(await isProfilesModuleEnabled())) {
    return { displayName: '', phone: '' }
  }
  const profile = (await getProfileByUserId(id)) ?? (await ensureProfile(id))
  if (!profile) return null
  return {
    displayName: profile.displayName.trim(),
    phone: profile.phone.trim(),
  }
}

/**
 * Profile block for the signed-in member's account download.
 * Same fields `src/core/auth/account-data.ts` writes under `profile`.
 * Null when Profiles is off, the id is empty, or the member has no row.
 */
export async function exportOwnProfileRecord(userId: string): Promise<{
  handle: string
  displayName: string
  headline: string
  bio: string
  birthDate: string | null
  gender: string | null
  country: string | null
  city: string | null
  website: string | null
  phone: string | null
  links: ProfileRecord['links']
  locale: string | null
  timezone: string | null
  status: ProfileRecord['status']
  createdAt: string
  updatedAt: string
} | null> {
  const id = userId.trim()
  if (!id) return null
  if (!(await isProfilesModuleEnabled())) return null
  const record = await getProfileByUserId(id)
  if (!record) return null
  return {
    handle: record.handle,
    displayName: record.displayName,
    headline: record.headline,
    bio: record.bio,
    birthDate: record.birthDate || null,
    gender: record.gender || null,
    country: record.country || null,
    city: record.city || null,
    website: record.website || null,
    phone: record.phone || null,
    links: record.links,
    locale: record.locale || null,
    timezone: record.timezone || null,
    status: record.status,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  }
}

/** Events / Forms: write phone / displayName only when the profile field is still empty. */
export { fillMissingProfileContact }

/** Through `loadModuleDoor('profiles-api-server')`. Tables bag for pack registry export. */
export async function exportOwnProfilesRecord(
  userId: string,
): Promise<AccountExportPayload | null> {
  return exportOwnProfilesRecordFromDb(userId)
}

/**
 * Through `loadModuleDoor('profiles-api-server')`. Staff accounts refused.
 * Keeps every Profiles row. Never calls purge.
 */
export async function hideOwnedProfilesContent(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  return hideOwnedProfilesContentInDb(input)
}

/**
 * Through `loadModuleDoor('profiles-api-server')`.
 * Core retention final-delete only — not the member hide path.
 */
export async function purgeOwnProfilesRecord(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  return purgeOwnProfilesRecordFromDb(input)
}
