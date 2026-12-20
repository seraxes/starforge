/**
 * Chat decisions for ASN 1.0 slices 1–8. Calls stay out. Video files stay out.
 * Stores apply these. Tests do not need a database.
 */

export type DmPolicy = 'everyone' | 'followers' | 'nobody'

export function dmPair(a: string, b: string): { ok: true; low: string; high: string } | { ok: false; reason: 'self' } {
  const left = a.trim()
  const right = b.trim()
  if (!left || !right || left === right) return { ok: false, reason: 'self' }
  return left < right ? { ok: true, low: left, high: right } : { ok: true, low: right, high: left }
}

export function nextSeq(lastSeq: number, clientKey: string, existingKey: string | null): { seq: number; reused: boolean } {
  const key = clientKey.trim()
  if (existingKey && existingKey === key) return { seq: lastSeq, reused: true }
  return { seq: lastSeq + 1, reused: false }
}

export function needsHistoryFetch(lastSeen: number, eventSeq: number): boolean {
  return eventSeq > lastSeen + 1
}

export function seqVisible(seq: number, firstVisibleSeq: number): boolean {
  return seq >= firstVisibleSeq
}

export function isActiveMember(leftAt: Date | string | null | undefined): boolean {
  return leftAt == null
}

export const CHAT_BODY_MAX = 4000
export const CHAT_PREVIEW_MAX = 140

export function previewText(body: string): string {
  const trimmed = body.trim()
  if (trimmed.length <= CHAT_PREVIEW_MAX) return trimmed
  return trimmed.slice(0, CHAT_PREVIEW_MAX)
}

export function decideSend(input: {
  member: boolean
  body: string
  attachmentCount: number
}): { ok: true } | { ok: false; reason: 'not_member' | 'empty' } {
  if (!input.member) return { ok: false, reason: 'not_member' }
  const body = input.body.trim()
  if (!body && input.attachmentCount < 1) return { ok: false, reason: 'empty' }
  if (body.length > CHAT_BODY_MAX) return { ok: false, reason: 'empty' }
  return { ok: true }
}

export function unreadCount(input: {
  lastSeq: number
  lastReadSeq: number
  tombstones: readonly number[]
  firstVisibleSeq: number
}): number {
  const start = Math.max(input.firstVisibleSeq, input.lastReadSeq + 1)
  let count = 0
  const tombs = new Set(input.tombstones)
  for (let seq = start; seq <= input.lastSeq; seq += 1) {
    if (!tombs.has(seq)) count += 1
  }
  return count
}

export function markRead(
  lastSeq: number,
  requested: number,
  currentLastReadSeq = 0,
): number {
  const last = Number.isFinite(lastSeq) ? Math.max(0, Math.trunc(lastSeq)) : 0
  const current = Number.isFinite(currentLastReadSeq)
    ? Math.max(0, Math.trunc(currentLastReadSeq))
    : 0
  const asked = Number.isFinite(requested) ? Math.trunc(requested) : current
  const capped = Math.min(Math.max(asked, 0), last)
  return Math.min(last, Math.max(current, capped))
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

export function decideDmStart(input: {
  blocked: boolean
  dmPolicy: DmPolicy
  senderIsFollowed: boolean
  socialEnabled: boolean
  chatDisabled: boolean
}): { ok: true } | { ok: false; reason: 'refused' } {
  if (input.chatDisabled || input.blocked || input.dmPolicy === 'nobody') {
    return { ok: false, reason: 'refused' }
  }
  if (input.dmPolicy === 'followers' && (!input.socialEnabled || !input.senderIsFollowed)) {
    return { ok: false, reason: 'refused' }
  }
  return { ok: true }
}

export function decideGroupAdd(input: {
  memberCount: number
  cap: number
  lastSeq: number
  blocked: boolean
}): { ok: true; firstVisibleSeq: number } | { ok: false; reason: 'cap' | 'refused' } {
  if (input.blocked) return { ok: false, reason: 'refused' }
  if (input.memberCount >= input.cap) return { ok: false, reason: 'cap' }
  return { ok: true, firstVisibleSeq: input.lastSeq + 1 }
}

export function decideAttachment(input: {
  count: number
  mime: string
  name: string
}): { ok: true } | { ok: false; reason: 'cap' | 'type' } {
  if (input.count >= 4) return { ok: false, reason: 'cap' }
  const mime = input.mime.trim().toLowerCase()
  const images = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
  const docs = ['application/pdf', 'text/plain']
  if (!images.includes(mime) && !docs.includes(mime)) return { ok: false, reason: 'type' }
  if (input.name.toLowerCase().endsWith('.docx') || input.name.toLowerCase().endsWith('.svg')) {
    return { ok: false, reason: 'type' }
  }
  return { ok: true }
}

export function pdfBytesMatch(bytes: Uint8Array): boolean {
  const head = String.fromCharCode(...bytes.slice(0, 4))
  return head === '%PDF'
}
