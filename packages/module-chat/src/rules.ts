/**
 * Chat decisions for slices 1–8. Calls stay out. Video files stay out.
 * Stores apply these. Tests do not need a database.
 */

export type DmPolicy = 'everyone' | 'followers' | 'nobody'

export type ChatMessagingFacts = {
  blocked: boolean
  dmPolicy: DmPolicy
  senderIsFollowed: boolean
  socialEnabled: boolean
  chatDisabled: boolean
}

export function normalizeDmPolicy(value: string | null | undefined): DmPolicy {
  if (value === 'followers' || value === 'nobody' || value === 'everyone') return value
  if (value == null || value === '') return 'everyone'
  return 'nobody'
}

export const CHAT_DM_POLICIES: readonly DmPolicy[] = ['everyone', 'followers', 'nobody']

/** Member write. Only the three stored values are accepted. */
export function decideDmPolicyWrite(
  raw: unknown,
): { ok: true; dmPolicy: DmPolicy } | { ok: false; reason: 'refused' } {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if ((CHAT_DM_POLICIES as readonly string[]).includes(value)) {
    return { ok: true, dmPolicy: value as DmPolicy }
  }
  return { ok: false, reason: 'refused' }
}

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

export const CHAT_MESSAGE_PAGE_DEFAULT = 50
export const CHAT_MESSAGE_PAGE_MAX = 100

export function clampMessagePageLimit(raw: number | null | undefined): number {
  if (raw == null || !Number.isFinite(raw)) return CHAT_MESSAGE_PAGE_DEFAULT
  return Math.min(CHAT_MESSAGE_PAGE_MAX, Math.max(1, Math.trunc(raw)))
}

/**
 * Inbox preview and time for one member. A latest message below
 * `firstVisibleSeq` shows nothing. A tombstoned latest message shows no body.
 */
export function inboxPreview(input: {
  lastSeq: number
  firstVisibleSeq: number
  lastPreview: string
  lastMessageAt: Date | null
  tombstones: readonly number[]
}): { lastPreview: string; lastMessageAt: Date | null } {
  if (input.lastSeq < 1 || !seqVisible(input.lastSeq, input.firstVisibleSeq)) {
    return { lastPreview: '', lastMessageAt: null }
  }
  if (input.tombstones.includes(input.lastSeq)) {
    return { lastPreview: '', lastMessageAt: input.lastMessageAt }
  }
  return { lastPreview: input.lastPreview, lastMessageAt: input.lastMessageAt }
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

export function decideDmStart(
  input: ChatMessagingFacts,
): { ok: true } | { ok: false; reason: 'refused' } {
  if (input.chatDisabled || input.blocked || input.dmPolicy === 'nobody') {
    return { ok: false, reason: 'refused' }
  }
  if (input.dmPolicy === 'followers' && (!input.socialEnabled || !input.senderIsFollowed)) {
    return { ok: false, reason: 'refused' }
  }
  return { ok: true }
}

/** Existing direct-message sends stay gated by block, nobody, and disabled chat. */
export function decideDmSend(input: {
  blocked: boolean
  dmPolicy: DmPolicy
  chatDisabled: boolean
}): { ok: true } | { ok: false; reason: 'refused' } {
  if (input.chatDisabled || input.blocked || input.dmPolicy === 'nobody') {
    return { ok: false, reason: 'refused' }
  }
  return { ok: true }
}

export function decideGroupAdd(
  input: ChatMessagingFacts & {
    memberCount: number
    cap: number
    lastSeq: number
  },
): { ok: true; firstVisibleSeq: number } | { ok: false; reason: 'cap' | 'refused' } {
  const start = decideDmStart(input)
  if (!start.ok) return start
  if (input.memberCount >= input.cap) return { ok: false, reason: 'cap' }
  return { ok: true, firstVisibleSeq: input.lastSeq + 1 }
}

export const CHAT_GROUP_CAP_DEFAULT = 32
export const CHAT_GROUP_TITLE_MAX = 80

export function decideGroupTitle(
  title: string,
): { ok: true; title: string } | { ok: false; reason: 'refused' } {
  const next = title.trim()
  if (!next || next.length > CHAT_GROUP_TITLE_MAX) {
    return { ok: false, reason: 'refused' }
  }
  return { ok: true, title: next }
}

/** Earliest remaining joinedAt becomes admin. Ties break on user id. */
export function nextGroupAdmin(
  remaining: readonly { userId: string; joinedAt: Date | string }[],
): string | null {
  if (remaining.length === 0) return null
  const ranked = [...remaining].sort((a, b) => {
    const left = new Date(a.joinedAt).getTime()
    const right = new Date(b.joinedAt).getTime()
    if (left !== right) return left - right
    return a.userId.localeCompare(b.userId)
  })
  return ranked[0]?.userId ?? null
}

/**
 * Group state after a member is purged. Same rule as admin leave: the
 * earliest remaining `joinedAt` becomes admin, and no remaining member closes it.
 */
export function purgeGroupOutcome(input: {
  adminUserId: string
  purgedUserId: string
  remaining: readonly { userId: string; joinedAt: Date | string }[]
}): { closed: boolean; adminUserId: string } {
  const others = input.remaining.filter((row) => row.userId !== input.purgedUserId)
  if (others.length === 0) {
    const admin = input.adminUserId === input.purgedUserId ? '' : input.adminUserId
    return { closed: true, adminUserId: admin }
  }
  if (input.adminUserId !== input.purgedUserId) {
    return { closed: false, adminUserId: input.adminUserId }
  }
  return { closed: false, adminUserId: nextGroupAdmin(others) ?? '' }
}

/** Door refusals stay generic. Cap is a refused add. */
export function groupAddDoorReason(
  decision: { ok: true; firstVisibleSeq: number } | { ok: false; reason: 'cap' | 'refused' },
): { ok: true; firstVisibleSeq: number } | { ok: false; reason: 'refused' } {
  if (decision.ok) return decision
  return { ok: false, reason: 'refused' }
}

export const CHAT_ATTACHMENT_MAX = 4
export const CHAT_DRAFT_CONTEXT = 'chat-draft'
/** Owner context after send binds the file. Sweep lists only `chat-draft`. */
export const CHAT_BOUND_CONTEXT = 'chat-bound'
export const CHAT_DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000
export const CHAT_IMAGE_MIMES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
] as const

export function decideAttachment(input: {
  count: number
  mime: string
  name: string
}): { ok: true } | { ok: false; reason: 'cap' | 'type' } {
  if (input.count >= CHAT_ATTACHMENT_MAX) return { ok: false, reason: 'cap' }
  const mime = input.mime.trim().toLowerCase()
  const images: readonly string[] = CHAT_IMAGE_MIMES
  const docs = ['application/pdf', 'text/plain']
  if (!images.includes(mime) && !docs.includes(mime)) return { ok: false, reason: 'type' }
  if (input.name.toLowerCase().endsWith('.docx') || input.name.toLowerCase().endsWith('.svg')) {
    return { ok: false, reason: 'type' }
  }
  return { ok: true }
}

/** Slice 6 bind path: PNG, JPEG, GIF, WebP only. */
export function decideChatImageAttachment(input: {
  count: number
  mime: string
  name: string
}): { ok: true } | { ok: false; reason: 'cap' | 'type' } {
  if (input.count >= CHAT_ATTACHMENT_MAX) return { ok: false, reason: 'cap' }
  const mime = input.mime.trim().toLowerCase()
  if (!(CHAT_IMAGE_MIMES as readonly string[]).includes(mime)) {
    return { ok: false, reason: 'type' }
  }
  if (input.name.toLowerCase().endsWith('.svg')) return { ok: false, reason: 'type' }
  return { ok: true }
}

export type ChatMediaServeFacts = {
  bound: boolean
  viewerUserId: string | null
  member: boolean
  tombstoned: boolean
  seq: number
  firstVisibleSeq: number
}

export type ChatMediaServeDecision =
  | { bound: false }
  | { bound: true; allow: false }
  | { bound: true; allow: true }

/** Membership and window only. Staff flags never open a bound chat file. */
export function decideChatMediaServe(
  input: ChatMediaServeFacts,
): ChatMediaServeDecision {
  if (!input.bound) return { bound: false }
  const viewer = input.viewerUserId?.trim() || ''
  if (!viewer) return { bound: true, allow: false }
  if (!input.member) return { bound: true, allow: false }
  if (input.tombstoned) return { bound: true, allow: false }
  if (!seqVisible(input.seq, input.firstVisibleSeq)) {
    return { bound: true, allow: false }
  }
  return { bound: true, allow: true }
}

/**
 * Unbound `chat-draft` file. Chat off, a guest, and anyone other than the
 * uploader are denied. Staff flags never open a draft.
 */
export function decideChatDraftMediaServe(input: {
  chatEnabled: boolean
  ownerUserId: string
  viewerUserId: string | null
}): ChatMediaServeDecision {
  if (!input.chatEnabled) return { bound: true, allow: false }
  const owner = input.ownerUserId.trim()
  const viewer = input.viewerUserId?.trim() || ''
  if (!owner || !viewer || viewer !== owner) {
    return { bound: true, allow: false }
  }
  return { bound: true, allow: true }
}

/** Host gate when the Chat door or checker is missing. */
export function chatDraftContextDeniesServe(
  context: string | null | undefined,
): boolean {
  return (context || '').trim() === CHAT_DRAFT_CONTEXT
}

/** Recheck bind immediately before delete. A file bound in the meantime stays. */
export function chatDraftIdsStillUnbound(
  candidateIds: readonly string[],
  boundNow: ReadonlySet<string>,
): string[] {
  const out: string[] = []
  for (const raw of candidateIds) {
    const mediaId = raw.trim()
    if (!mediaId || boundNow.has(mediaId)) continue
    out.push(mediaId)
  }
  return out
}

/**
 * Composer library: this member’s `chat-draft` uploads that are not bound yet.
 * A profile avatar or any other context is never offered.
 */
export function chatDraftLibraryIds(
  owned: readonly { mediaId: string; context: string }[],
  boundMediaIds: ReadonlySet<string>,
): string[] {
  const out: string[] = []
  for (const row of owned) {
    const mediaId = row.mediaId.trim()
    if (!mediaId || row.context.trim() !== CHAT_DRAFT_CONTEXT) continue
    if (boundMediaIds.has(mediaId)) continue
    out.push(mediaId)
  }
  return out
}

/** Postgres undefined_table on an `sf_chat_*` relation only. */
export function isMissingChatTableError(error: unknown): boolean {
  let current: unknown = error
  for (let depth = 0; current && depth < 4; depth += 1) {
    const item = current as { code?: unknown; message?: unknown; cause?: unknown }
    const message = typeof item.message === 'string' ? item.message : String(current)
    if (/(?<!of )relation "sf_chat_[a-z0-9_]+" does not exist/i.test(message)) return true
    if (item.code === '42P01' && /\bsf_chat_[a-z0-9_]+/i.test(message)) return true
    current = item.cause
  }
  return false
}

export function unboundChatDraftIds(
  drafts: readonly { mediaId: string; createdAt: Date }[],
  boundMediaIds: ReadonlySet<string>,
  now: Date,
  maxAgeMs = CHAT_DRAFT_MAX_AGE_MS,
): string[] {
  const cutoff = now.getTime() - maxAgeMs
  const out: string[] = []
  for (const row of drafts) {
    const mediaId = row.mediaId.trim()
    if (!mediaId) continue
    if (boundMediaIds.has(mediaId)) continue
    if (row.createdAt.getTime() > cutoff) continue
    out.push(mediaId)
  }
  return out
}

export function pdfBytesMatch(bytes: Uint8Array): boolean {
  const head = String.fromCharCode(...bytes.slice(0, 4))
  return head === '%PDF'
}

/** Report snapshot copies the target plus this many preceding visible messages. */
export const CHAT_REPORT_PRECEDING = 5

export const CHAT_REPORT_REASONS = [
  'spam',
  'harassment',
  'hate',
  'sexual',
  'violence',
  'other',
] as const

export type ChatReportReason = (typeof CHAT_REPORT_REASONS)[number]

export const CHAT_REPORT_REASON_MAX = 32
export const CHAT_REPORT_LIST_DEFAULT = 100
export const CHAT_REPORT_LIST_MAX = 200

export function clampReportListLimit(raw: number | null | undefined): number {
  if (raw == null || !Number.isFinite(raw)) return CHAT_REPORT_LIST_DEFAULT
  return Math.min(CHAT_REPORT_LIST_MAX, Math.max(1, Math.trunc(raw)))
}

/** Report reason is one code from the canned set. Anything else is refused. */
export function decideReportReason(
  raw: unknown,
): { ok: true; reason: ChatReportReason } | { ok: false; reason: 'refused' } {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (!value || value.length > CHAT_REPORT_REASON_MAX) {
    return { ok: false, reason: 'refused' }
  }
  if ((CHAT_REPORT_REASONS as readonly string[]).includes(value)) {
    return { ok: true, reason: value as ChatReportReason }
  }
  return { ok: false, reason: 'refused' }
}

export type ChatReportStatus = 'open' | 'resolved'

export type ChatReportSnapshotMessage = {
  id: string
  seq: number
  senderId: string
  body: string
  deleted: boolean
}

export function decideChatQueueAccess(input: {
  isAppAdmin: boolean
  canAccessAdminChat: boolean
}): boolean {
  return input.isAppAdmin || input.canAccessAdminChat
}

/**
 * A sender tombstones only while still an active member whose window holds
 * the message. Report-queue staff need an open report.
 */
export function decideTombstone(input: {
  isSender: boolean
  isStaff: boolean
  hasOpenReport: boolean
  senderActive?: boolean
}): { ok: true } | { ok: false; reason: 'refused' } {
  if (input.isSender && input.senderActive !== false) return { ok: true }
  if (input.isStaff && input.hasOpenReport) return { ok: true }
  return { ok: false, reason: 'refused' }
}

export function precedingVisibleMessages<T extends { seq: number }>(
  messages: readonly T[],
  targetSeq: number,
  firstVisibleSeq: number,
  limit = CHAT_REPORT_PRECEDING,
): T[] {
  return messages
    .filter(
      (row) =>
        seqVisible(row.seq, firstVisibleSeq) && row.seq < targetSeq,
    )
    .sort((a, b) => a.seq - b.seq)
    .slice(-limit)
}

export function snapshotIncludesUser(
  snapshot: readonly ChatReportSnapshotMessage[],
  userId: string,
): boolean {
  const id = userId.trim()
  if (!id) return false
  return snapshot.some((row) => row.senderId === id)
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
