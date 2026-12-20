/**
 * Client-safe Chat helpers for host UI.
 *
 * These live in the host tree so Core Update can compile while the pinned
 * Chat package is still 0.1.0. Keep them aligned with `@seraxes/module-chat`
 * `rules.ts`.
 */

export type DmPolicy = 'everyone' | 'followers' | 'nobody'

export const CHAT_DM_POLICIES: readonly DmPolicy[] = ['everyone', 'followers', 'nobody']

export function needsHistoryFetch(lastSeen: number, eventSeq: number): boolean {
  return eventSeq > lastSeen + 1
}

export type ChatSendAttempt = { key: string; signature: string }

export function sendAttemptSignature(
  conversationId: string,
  body: string,
  mediaIds: readonly string[],
): string {
  return JSON.stringify([conversationId, body.trim(), [...mediaIds]])
}

/**
 * One client key per send attempt. A retry of the same draft reuses the key
 * so a lost response does not create a second row.
 */
export function sendAttemptKey(
  previous: ChatSendAttempt | null,
  signature: string,
  mint: () => string,
): ChatSendAttempt {
  if (previous && previous.signature === signature) return previous
  return { key: mint(), signature }
}

export function showsPerMessageSeen(kind: 'dm' | 'group'): boolean {
  return kind === 'dm'
}

export function dmSeen(input: {
  kind: 'dm' | 'group'
  latestOwnSeq: number | null
  otherLastReadSeq: number
}): boolean {
  if (!showsPerMessageSeen(input.kind)) return false
  if (input.latestOwnSeq == null || input.latestOwnSeq < 1) return false
  return input.otherLastReadSeq >= input.latestOwnSeq
}

export function latestOwnSeq(
  messages: readonly { seq: number; senderId: string; deletedAt: Date | string | null }[],
  actorUserId: string,
): number | null {
  let latest: number | null = null
  for (const row of messages) {
    if (row.senderId !== actorUserId) continue
    if (row.deletedAt != null) continue
    if (latest == null || row.seq > latest) latest = row.seq
  }
  return latest
}

export const CHAT_REPORT_REASONS = [
  'spam',
  'harassment',
  'hate',
  'sexual',
  'violence',
  'other',
] as const

export type ChatReportReason = (typeof CHAT_REPORT_REASONS)[number]

export type ChatReportSnapshotMessage = {
  id: string
  seq: number
  senderId: string
  body: string
  deleted: boolean
}

export function parseChatReportSnapshot(raw: string): ChatReportSnapshotMessage[] {
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const out: ChatReportSnapshotMessage[] = []
    for (const row of parsed) {
      if (!row || typeof row !== 'object') continue
      const item = row as Record<string, unknown>
      if (typeof item.id !== 'string' || typeof item.seq !== 'number') continue
      out.push({
        id: item.id,
        seq: item.seq,
        senderId: typeof item.senderId === 'string' ? item.senderId : '',
        body: typeof item.body === 'string' ? item.body : '',
        deleted: Boolean(item.deleted),
      })
    }
    return out
  } catch {
    return []
  }
}
