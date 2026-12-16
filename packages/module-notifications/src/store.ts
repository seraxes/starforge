/**
 * Persist bell rows. Publish ids only. Never the body.
 */

import 'server-only'

import { and, eq, isNull } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'
import { getRealtimePort } from '@/core/realtime'
import { sfNotificationPrefs, sfNotifications } from '@/modules/notifications/schema'

import {
  decideRecord,
  emailChannelAllows,
  isNotificationKind,
  unreadCount,
  type ChannelPref,
  type NotificationRow,
} from './rules'

async function loadPref(userId: string, kind: string): Promise<ChannelPref | null> {
  const [row] = await db
    .select({ inApp: sfNotificationPrefs.inApp, email: sfNotificationPrefs.email })
    .from(sfNotificationPrefs)
    .where(and(eq(sfNotificationPrefs.userId, userId), eq(sfNotificationPrefs.kind, kind)))
    .limit(1)
  if (!row) return null
  return { inApp: row.inApp !== false, email: row.email !== false }
}

export async function recordNotification(input: {
  userId: string
  kind: string
  sourceModule: string
  sourceId: string
}): Promise<{ ok: true; id: string } | { ok: false; reason: 'invalid' | 'in_app_off' | 'failed' }> {
  const pref = isNotificationKind(input.kind)
    ? await loadPref(input.userId.trim(), input.kind).catch(() => null)
    : null
  const decision = decideRecord({
    ...input,
    pref,
    newId: () => `ntf_${randomUUID().replace(/-/g, '')}`,
  })
  if (decision.action === 'skip') return { ok: false, reason: decision.reason }
  try {
    await db.insert(sfNotifications).values({
      id: decision.row.id,
      userId: decision.row.userId,
      kind: decision.row.kind,
      sourceModule: decision.row.sourceModule,
      sourceId: decision.row.sourceId,
      readAt: null,
      createdAt: decision.row.createdAt,
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/duplicate|unique/i.test(msg)) return { ok: true, id: decision.row.id }
    console.error('[notifications] insert failed', error)
    return { ok: false, reason: 'failed' }
  }
  try {
    await getRealtimePort().publish(
      `user:${decision.publish.userId}`,
      'notification.created',
      { id: decision.publish.id },
    )
  } catch (error) {
    console.error('[notifications] publish failed', error)
  }
  return { ok: true, id: decision.row.id }
}

export async function countUnread(userId: string): Promise<number> {
  const id = userId.trim()
  if (!id) return 0
  try {
    const rows = await db
      .select({
        id: sfNotifications.id,
        userId: sfNotifications.userId,
        kind: sfNotifications.kind,
        sourceModule: sfNotifications.sourceModule,
        sourceId: sfNotifications.sourceId,
        readAt: sfNotifications.readAt,
        createdAt: sfNotifications.createdAt,
      })
      .from(sfNotifications)
      .where(and(eq(sfNotifications.userId, id), isNull(sfNotifications.readAt)))
    const mapped: NotificationRow[] = []
    for (const row of rows) {
      if (!isNotificationKind(row.kind)) continue
      mapped.push({
        id: row.id,
        userId: row.userId,
        kind: row.kind,
        sourceModule: row.sourceModule,
        sourceId: row.sourceId,
        readAt: row.readAt,
        createdAt: row.createdAt,
      })
    }
    return unreadCount(mapped, id)
  } catch {
    return 0
  }
}

export async function emailChannelAllowsForUser(userId: string, kind: string): Promise<boolean> {
  if (!isNotificationKind(kind)) return true
  try {
    const pref = await loadPref(userId.trim(), kind)
    return emailChannelAllows(pref)
  } catch {
    return true
  }
}
