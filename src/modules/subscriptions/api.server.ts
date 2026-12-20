/**
 * Host shim — account door lives in `@seraxes/module-subscriptions`.
 *
 * Callers and Core retention use `@/modules/subscriptions/api.server` only.
 * Do not import the package store or schema.
 *
 * Core Update keeps the pinned Subscriptions version. Subscriptions 0.1.0
 * has no `./api.server` export, so this door loads that path by name.
 *
 * Account doors: exportOwnSubscriptionsRecord / hideOwnedSubscriptionsContent /
 * purgeOwnSubscriptionsRecord on `subscriptions-api-server` (`loadModuleDoor`).
 */

import 'server-only'

import { loadOptionalPackModule } from '@/core/modules/load-optional-pack-export'

const PACK_DOOR = '@seraxes/module-subscriptions/api.server'

export type AccountExportPayload = {
  exportedAt: string
  userId: string
  tables: Record<string, unknown[]>
}

export type AccountHideResult =
  | { ok: true; purged: false }
  | { ok: false; reason: 'invalid' | 'disabled' | 'staff_account' | 'not_found' }

export type AccountPurgeResult =
  | { ok: true; purged: true }
  | { ok: false; reason: 'invalid' | 'disabled' | 'staff_account' | 'not_found' }

type SubscriptionsServerDoor = {
  exportOwnSubscriptionsRecord?: (
    userId: string,
  ) => Promise<AccountExportPayload | null>
  hideOwnedSubscriptionsContent?: (input: {
    userId: string
    isStaff?: boolean
  }) => Promise<AccountHideResult>
  purgeOwnSubscriptionsRecord?: (input: {
    userId: string
  }) => Promise<AccountPurgeResult>
}

async function loadSubscriptionsServerDoor(): Promise<SubscriptionsServerDoor | null> {
  return loadOptionalPackModule<SubscriptionsServerDoor>(PACK_DOOR)
}

export async function exportOwnSubscriptionsRecord(
  userId: string,
): Promise<AccountExportPayload | null> {
  const door = await loadSubscriptionsServerDoor()
  if (typeof door?.exportOwnSubscriptionsRecord !== 'function') return null
  return door.exportOwnSubscriptionsRecord(userId)
}

export async function hideOwnedSubscriptionsContent(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  const door = await loadSubscriptionsServerDoor()
  if (typeof door?.hideOwnedSubscriptionsContent !== 'function') {
    return { ok: false, reason: 'disabled' }
  }
  return door.hideOwnedSubscriptionsContent(input)
}

export async function purgeOwnSubscriptionsRecord(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  const door = await loadSubscriptionsServerDoor()
  if (typeof door?.purgeOwnSubscriptionsRecord !== 'function') {
    return { ok: false, reason: 'disabled' }
  }
  return door.purgeOwnSubscriptionsRecord(input)
}
