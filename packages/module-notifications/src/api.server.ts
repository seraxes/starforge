import 'server-only'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { runNotificationsDoor } from './door'
import {
  countUnread,
  emailChannelAllowsForUser,
  recordNotification,
} from './store'

export { NOTIFICATIONS_MODULE_ID } from './ids'
export { runNotificationsDoor } from './door'

async function enabled(): Promise<boolean> {
  try {
    const settings = await getSiteSettings()
    return isCatalogModuleEnabled(settings, MODULE_IDS.notifications)
  } catch {
    return false
  }
}

export async function recordNotificationThroughDoor(input: {
  userId: string
  kind: string
  sourceModule: string
  sourceId: string
}) {
  const door = await runNotificationsDoor(enabled, () => recordNotification(input))
  if (!door.ok) return { ok: false as const, reason: door.reason }
  return door.value
}

export async function countUnreadThroughDoor(userId: string): Promise<number> {
  const door = await runNotificationsDoor(enabled, () => countUnread(userId))
  if (!door.ok) return 0
  return door.value
}

export async function emailChannelAllowsThroughDoor(
  userId: string,
  kind: string,
): Promise<boolean> {
  const door = await runNotificationsDoor(enabled, () => emailChannelAllowsForUser(userId, kind))
  if (!door.ok) return true
  return door.value
}
