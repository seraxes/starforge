/**
 * In-app bell rules. Social and Chat do not store these rows.
 * Email stays on Email Manager. A missing preference is on for both channels.
 */

export const NOTIFICATION_KINDS = [
  'friend.requested',
  'comment',
  'reaction',
  'mention',
  'chat.message',
] as const

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

export type NotificationRow = {
  id: string
  userId: string
  kind: NotificationKind
  sourceModule: string
  sourceId: string
  readAt: Date | null
  createdAt: Date
}

export type ChannelPref = {
  inApp: boolean
  email: boolean
}

export function isNotificationKind(value: string): value is NotificationKind {
  return (NOTIFICATION_KINDS as readonly string[]).includes(value)
}

export function decideRecord(input: {
  userId: string
  kind: string
  sourceModule: string
  sourceId: string
  pref: ChannelPref | null
  now?: Date
  newId?: () => string
}):
  | { action: 'insert'; row: NotificationRow; publish: { userId: string; id: string } }
  | { action: 'skip'; reason: 'invalid' | 'in_app_off' } {
  const userId = input.userId.trim()
  const sourceModule = input.sourceModule.trim()
  const sourceId = input.sourceId.trim()
  if (!userId || !sourceModule || !sourceId || !isNotificationKind(input.kind)) {
    return { action: 'skip', reason: 'invalid' }
  }
  if (input.pref && input.pref.inApp === false) {
    return { action: 'skip', reason: 'in_app_off' }
  }
  const id = (input.newId ?? (() => 'ntf'))()
  return {
    action: 'insert',
    row: {
      id,
      userId,
      kind: input.kind,
      sourceModule,
      sourceId,
      readAt: null,
      createdAt: input.now ?? new Date(),
    },
    publish: { userId, id },
  }
}

export function unreadCount(rows: readonly NotificationRow[], userId: string): number {
  const id = userId.trim()
  return rows.filter((row) => row.userId === id && row.readAt == null).length
}

/** Missing preference stays on. Opt-out suppresses the existing Email Manager trigger. */
export function emailChannelAllows(pref: ChannelPref | null): boolean {
  if (!pref) return true
  return pref.email !== false
}
