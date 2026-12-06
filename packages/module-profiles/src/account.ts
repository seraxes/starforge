/**
 * product:profiles account doors — export / hide / purge.
 *
 * Core calls these through `loadModuleDoor('profiles-api-server')`.
 * Hide keeps every registered table’s rows. Purge runs only when Core asks
 * after retention + final approval. This pack does not own the one-year clock.
 * A staff account is refused by the member hide flow (`staff_account`).
 *
 * Public absence while retained uses Core `sf_users.hiddenAt` (see getPersonas).
 * Profile `status` stays the admin-hide flag and is not flipped here.
 */

import type { ProfileRecord } from './types'

/** Every Profiles-owned table (`sf_profiles` / `sf_profiles_*`) must appear here. */
export const PROFILES_ACCOUNT_TABLE_NAMES = ['sf_profiles'] as const

export type ProfilesAccountTableName = (typeof PROFILES_ACCOUNT_TABLE_NAMES)[number]

export type AccountProfileRow = ProfileRecord

export type ProfilesAccountBag = {
  profiles: Map<string, AccountProfileRow>
}

export type ProfilesAccountTableHandlers = {
  table: ProfilesAccountTableName
  exportRows: (bag: ProfilesAccountBag, userId: string) => unknown[]
  /** Must keep rows. */
  hide: (bag: ProfilesAccountBag, userId: string, now: Date) => void
  /** Hard-delete this user’s rows from the table. */
  purge: (bag: ProfilesAccountBag, userId: string) => void
}

export type AccountDoorRefuseReason =
  | 'invalid'
  | 'disabled'
  | 'staff_account'
  | 'not_found'

export type AccountHideResult =
  | { ok: true; purged: false }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountPurgeResult =
  | { ok: true; purged: true }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountExportPayload = {
  exportedAt: string
  userId: string
  tables: Record<ProfilesAccountTableName, unknown[]>
}

/** Parse `pgTable('sf_profiles…')` names from schema.ts source text. */
export function listSfProfilesTablesFromSchemaSource(source: string): string[] {
  const found = new Set<string>()
  for (const match of source.matchAll(
    /pgTable\(\s*['"](sf_profiles(?:_[a-z0-9_]+)?)['"]/g,
  )) {
    const name = match[1]
    if (name) found.add(name)
  }
  return [...found].sort()
}

export function listRegisteredProfilesAccountTables(): ProfilesAccountTableName[] {
  return [...PROFILES_ACCOUNT_TABLE_NAMES]
}

function emptyBag(): ProfilesAccountBag {
  return {
    profiles: new Map(),
  }
}

/** Registry: one entry per Profiles-owned table with export / hide / purge. */
export const PROFILES_ACCOUNT_REGISTRY: readonly ProfilesAccountTableHandlers[] = [
  {
    table: 'sf_profiles',
    exportRows: (bag, userId) => {
      const row = bag.profiles.get(userId)
      return row ? [row] : []
    },
    hide: () => {
      /* keep rows — public absence uses Core sf_users.hiddenAt */
    },
    purge: (bag, userId) => {
      bag.profiles.delete(userId)
    },
  },
]

/**
 * GDPR-style export of this member’s Profiles rows.
 * Returns null when userId is empty (caller treats as omit).
 */
export function exportOwnProfilesRecord(
  bag: ProfilesAccountBag,
  userId: string,
  opts?: { now?: Date },
): AccountExportPayload | null {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = {} as Record<ProfilesAccountTableName, unknown[]>
  for (const handlers of PROFILES_ACCOUNT_REGISTRY) {
    tables[handlers.table] = handlers.exportRows(bag, id)
  }
  return {
    exportedAt: now.toISOString(),
    userId: id,
    tables,
  }
}

/**
 * Member / Core hide door. Keeps every table’s rows.
 * Never calls purge. Staff accounts are refused (`staff_account`).
 */
export function hideOwnedProfilesContent(
  bag: ProfilesAccountBag,
  input: { userId: string; isStaff?: boolean },
  opts?: { now?: Date },
): AccountHideResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }

  const now = opts?.now ?? new Date()
  for (const handlers of PROFILES_ACCOUNT_REGISTRY) {
    handlers.hide(bag, userId, now)
  }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s rows from every registered table.
 * Not called by the member hide flow.
 */
export function purgeOwnProfilesRecord(
  bag: ProfilesAccountBag,
  input: { userId: string },
): AccountPurgeResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  for (const handlers of PROFILES_ACCOUNT_REGISTRY) {
    handlers.purge(bag, userId)
  }
  return { ok: true, purged: true }
}

/**
 * In-memory account bag for unit tests.
 * Optional `onPurge` / `onHide` let tests assert the member path never purges.
 */
export function createAccountMemory(opts?: {
  now?: () => Date
  onPurge?: (userId: string) => void
  onHide?: (userId: string) => void
}): {
  bag: ProfilesAccountBag
  exportOwn: (userId: string) => AccountExportPayload | null
  hideOwned: (input: { userId: string; isStaff?: boolean }) => AccountHideResult
  purgeOwn: (input: { userId: string }) => AccountPurgeResult
  seedProfile: (row: AccountProfileRow) => void
  countOwnedProfiles: (userId: string) => number
} {
  const bag = emptyBag()
  const now = opts?.now ?? (() => new Date())

  return {
    bag,
    exportOwn: (userId) => exportOwnProfilesRecord(bag, userId, { now: now() }),
    hideOwned: (input) => {
      opts?.onHide?.(input.userId.trim())
      return hideOwnedProfilesContent(bag, input, { now: now() })
    },
    purgeOwn: (input) => {
      opts?.onPurge?.(input.userId.trim())
      return purgeOwnProfilesRecord(bag, input)
    },
    seedProfile: (row) => {
      bag.profiles.set(row.userId, row)
    },
    countOwnedProfiles: (userId) => (bag.profiles.has(userId) ? 1 : 0),
  }
}
