/**
 * Chat store flow for direct messages and groups.
 * Persistence is injected so tests do not need Postgres.
 * Decisions stay in rules.ts.
 */

import {
  CHAT_ATTACHMENT_MAX,
  CHAT_DRAFT_CONTEXT,
  CHAT_GROUP_CAP_DEFAULT,
  CHAT_REPORT_PRECEDING,
  chatDraftIdsStillUnbound,
  chatDraftLibraryIds,
  clampMessagePageLimit,
  clampReportListLimit,
  decideAttachment,
  decideChatQueueAccess,
  decideDmPolicyWrite,
  decideDmSend,
  decideDmStart,
  decideGroupAdd,
  decideGroupTitle,
  decideReportReason,
  decideSend,
  decideTombstone,
  dmPair,
  groupAddDoorReason,
  inboxPreview,
  isActiveMember,
  markRead as clampLastReadSeq,
  nextGroupAdmin,
  nextSeq,
  normalizeDmPolicy,
  precedingVisibleMessages,
  previewText,
  seqVisible,
  unboundChatDraftIds,
  unreadCount,
  type ChatMessagingFacts,
  type ChatReportSnapshotMessage,
} from './rules'
import type {
  AddGroupMemberInput,
  AddGroupMemberResult,
  ChatAttachmentRecord,
  ChatConversationRecord,
  ChatDraftMediaFacts,
  ChatInboxRow,
  ChatMemberRecord,
  ChatMessageRecord,
  ChatMessageWithAttachments,
  ChatPublishPayload,
  ChatReportRecord,
  ChatRuntime,
  ChatStaffGate,
  ChatTx,
  ChatOwnPrefs,
  CreateGroupInput,
  CreateGroupResult,
  GetOwnChatPrefsResult,
  LeaveGroupInput,
  ListChatDisabledInput,
  ListChatDisabledResult,
  ListChatDraftLibraryResult,
  SetChatDisabledInput,
  SetChatDisabledResult,
  SetDmPolicyInput,
  SetDmPolicyResult,
  LeaveGroupResult,
  ListChatReportsInput,
  ListChatReportsResult,
  ListInboxInput,
  ListInboxResult,
  ListMessagesInput,
  ListMessagesResult,
  MarkReadInput,
  MarkReadResult,
  OpenOrCreateDmInput,
  OpenOrCreateDmResult,
  RemoveGroupMemberInput,
  RemoveGroupMemberResult,
  RenameGroupInput,
  RenameGroupResult,
  ReportMessageInput,
  ReportMessageResult,
  ResolveChatReportInput,
  ResolveChatReportResult,
  SendMessageInput,
  SendMessageResult,
  TombstoneMessageInput,
  TombstoneMessageResult,
} from './types'

export const CHAT_SEND_RATE_LIMIT = 30
export const CHAT_SEND_RATE_WINDOW_SEC = 60
export const CHAT_CREATE_RATE_LIMIT = 20
export const CHAT_CREATE_RATE_WINDOW_SEC = 86_400
export const CHAT_REPORT_RATE_LIMIT = 10
export const CHAT_REPORT_RATE_WINDOW_SEC = 3_600
export const CHAT_PREFS_RATE_LIMIT = 20
export const CHAT_PREFS_RATE_WINDOW_SEC = 3_600
export const CHAT_MESSAGE_EVENT = 'chat.message'

function userChannel(userId: string): string {
  return `user:${userId}`
}

function uniqueMediaIds(raw: readonly string[] | undefined): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const value of raw ?? []) {
    const id = value.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

async function resolveChatDrafts(
  runtime: ChatRuntime,
  actorUserId: string,
  mediaIds: readonly string[],
): Promise<
  | { ok: true; rows: Array<ChatDraftMediaFacts & { mediaId: string }> }
  | { ok: false; reason: 'refused' }
> {
  if (mediaIds.length === 0) return { ok: true, rows: [] }
  if (mediaIds.length > CHAT_ATTACHMENT_MAX) return { ok: false, reason: 'refused' }
  let mediaEnabled = false
  try {
    mediaEnabled = runtime.isMediaEnabled ? await runtime.isMediaEnabled() : false
  } catch {
    mediaEnabled = false
  }
  if (!mediaEnabled || !runtime.findChatDraftMedia) {
    return { ok: false, reason: 'refused' }
  }
  const rows: Array<ChatDraftMediaFacts & { mediaId: string }> = []
  for (const [index, mediaId] of mediaIds.entries()) {
    let facts: ChatDraftMediaFacts | null = null
    try {
      facts = await runtime.findChatDraftMedia(actorUserId, mediaId)
    } catch {
      facts = null
    }
    if (!facts) return { ok: false, reason: 'refused' }
    const allowed = decideAttachment({
      count: index,
      mime: facts.mime,
      name: facts.name,
    })
    if (!allowed.ok) return { ok: false, reason: 'refused' }
    const bound = await runtime.withTx((tx) => tx.findAttachmentByMediaId(mediaId))
    if (bound) return { ok: false, reason: 'refused' }
    rows.push({ mediaId, mime: facts.mime, byteSize: facts.byteSize, name: facts.name })
  }
  return { ok: true, rows }
}

async function rateOk(
  runtime: ChatRuntime,
  key: string,
  limit: number,
  windowSec: number,
): Promise<boolean> {
  if (!runtime.consume) return true
  return runtime.consume(key, { limit, windowSec })
}

async function activeMember(
  tx: ChatTx,
  conversationId: string,
  userId: string,
): Promise<ChatMemberRecord | null> {
  const member = await tx.findMember(conversationId, userId)
  if (!member || !isActiveMember(member.leftAt)) return null
  return member
}

function otherDmUserIdFromPair(
  conversation: ChatConversationRecord,
  actorUserId: string,
): string | null {
  if (conversation.kind !== 'dm') return null
  if (conversation.userLow === actorUserId) return conversation.userHigh
  if (conversation.userHigh === actorUserId) return conversation.userLow
  return null
}

async function loadMessagingFacts(
  runtime: ChatRuntime,
  actorUserId: string,
  otherUserId: string,
): Promise<ChatMessagingFacts> {
  const prefs = await runtime.withTx(async (tx) => {
    const actorPrefs = await tx.findPrefs(actorUserId)
    const otherPrefs = await tx.findPrefs(otherUserId)
    return { actorPrefs, otherPrefs }
  })
  const chatDisabled = Boolean(
    prefs.actorPrefs?.chatDisabledAt || prefs.otherPrefs?.chatDisabledAt,
  )
  const dmPolicy = normalizeDmPolicy(prefs.otherPrefs?.dmPolicy)
  let socialEnabled = false
  try {
    socialEnabled = runtime.isSocialEnabled ? await runtime.isSocialEnabled() : false
  } catch {
    socialEnabled = false
  }
  let blocked = false
  let senderIsFollowed = false
  if (socialEnabled) {
    try {
      blocked = runtime.areBlocked
        ? await runtime.areBlocked(actorUserId, otherUserId)
        : true
    } catch {
      blocked = true
    }
    try {
      senderIsFollowed = runtime.findFollow
        ? await runtime.findFollow(otherUserId, actorUserId)
        : false
    } catch {
      senderIsFollowed = false
    }
  }
  return { blocked, dmPolicy, senderIsFollowed, socialEnabled, chatDisabled }
}

async function createDailyCap(runtime: ChatRuntime): Promise<number> {
  if (!runtime.createDailyCap) return CHAT_CREATE_RATE_LIMIT
  try {
    const cap = await runtime.createDailyCap()
    if (!Number.isFinite(cap) || cap < 1) return CHAT_CREATE_RATE_LIMIT
    return Math.trunc(cap)
  } catch {
    return CHAT_CREATE_RATE_LIMIT
  }
}

export async function openOrCreateDmWith(
  runtime: ChatRuntime,
  input: OpenOrCreateDmInput,
): Promise<OpenOrCreateDmResult> {
  const actorUserId = input.actorUserId.trim()
  const otherUserId = input.otherUserId.trim()
  const pair = dmPair(actorUserId, otherUserId)
  if (!pair.ok) return { ok: false, reason: 'refused' }
  if (runtime.userExists) {
    try {
      if (!(await runtime.userExists(otherUserId))) return { ok: false, reason: 'refused' }
    } catch {
      return { ok: false, reason: 'refused' }
    }
  }

  const existing = await runtime.withTx(async (tx) => tx.findDm(pair.low, pair.high))
  if (existing) {
    const member = await runtime.withTx((tx) =>
      activeMember(tx, existing.id, actorUserId),
    )
    if (!member) return { ok: false, reason: 'refused' }
    return { ok: true, conversation: existing, created: false }
  }

  const start = decideDmStart(
    await loadMessagingFacts(runtime, actorUserId, otherUserId),
  )
  if (!start.ok) return { ok: false, reason: 'refused' }

  const allowed = await rateOk(
    runtime,
    `chat-create:${actorUserId}`,
    await createDailyCap(runtime),
    CHAT_CREATE_RATE_WINDOW_SEC,
  )
  if (!allowed) return { ok: false, reason: 'rate_limited' }

  const now = runtime.now()
  const conversation: ChatConversationRecord = {
    id: runtime.newId('cht'),
    kind: 'dm',
    userLow: pair.low,
    userHigh: pair.high,
    title: '',
    adminUserId: '',
    lastSeq: 0,
    lastPreview: '',
    lastMessageAt: null,
    closedAt: null,
    createdAt: now,
  }

  try {
    const created = await runtime.withTx(async (tx) => {
      const raced = await tx.findDm(pair.low, pair.high)
      if (raced) return { conversation: raced, created: false as const }
      const inserted = await tx.insertConversation(conversation)
      if (inserted === 'conflict') {
        const again = await tx.findDm(pair.low, pair.high)
        if (!again) return null
        return { conversation: again, created: false as const }
      }
      const members: ChatMemberRecord[] = [pair.low, pair.high].map((userId) => ({
        id: runtime.newId('chm'),
        conversationId: conversation.id,
        userId,
        joinedAt: now,
        leftAt: null,
        firstVisibleSeq: 1,
        lastReadSeq: 0,
      }))
      for (const member of members) {
        await tx.insertMember(member)
      }
      return { conversation, created: true as const }
    })
    if (!created) return { ok: false, reason: 'refused' }
    const member = await runtime.withTx((tx) =>
      activeMember(tx, created.conversation.id, actorUserId),
    )
    if (!member) return { ok: false, reason: 'refused' }
    return { ok: true, conversation: created.conversation, created: created.created }
  } catch {
    const raced = await runtime.withTx((tx) => tx.findDm(pair.low, pair.high))
    if (!raced) return { ok: false, reason: 'refused' }
    const member = await runtime.withTx((tx) =>
      activeMember(tx, raced.id, actorUserId),
    )
    if (!member) return { ok: false, reason: 'refused' }
    return { ok: true, conversation: raced, created: false }
  }
}

async function publishMessage(
  runtime: ChatRuntime,
  conversation: ChatConversationRecord,
  message: ChatMessageRecord,
  memberUserIds: readonly string[],
): Promise<void> {
  const payload: ChatPublishPayload = {
    conversationId: conversation.id,
    messageId: message.id,
    seq: message.seq,
    senderId: message.senderId,
    kind: conversation.kind,
  }
  try {
    for (const userId of memberUserIds) {
      await runtime.publish(userChannel(userId), CHAT_MESSAGE_EVENT, payload)
    }
  } catch (error) {
    console.error('[chat] publish failed', error)
  }
}

export async function sendMessageWith(
  runtime: ChatRuntime,
  input: SendMessageInput,
): Promise<SendMessageResult> {
  const actorUserId = input.actorUserId.trim()
  const conversationId = input.conversationId.trim()
  const clientKey = input.clientKey.trim()
  if (!actorUserId || !conversationId) return { ok: false, reason: 'not_member' }

  const gate = await runtime.withTx(async (tx) => {
    const conversation = await tx.findConversation(conversationId)
    const member = conversation
      ? await activeMember(tx, conversationId, actorUserId)
      : null
    return { conversation, member }
  })
  if (!gate.conversation || !gate.member) return { ok: false, reason: 'not_member' }
  if (gate.conversation.closedAt) return { ok: false, reason: 'refused' }
  if (!clientKey) return { ok: false, reason: 'empty' }

  const existing = await runtime.withTx((tx) =>
    tx.findMessageByClientKey(conversationId, actorUserId, clientKey),
  )
  if (existing) {
    const reused = nextSeq(gate.conversation.lastSeq, clientKey, existing.clientKey)
    if (reused.reused) return { ok: true, message: existing, reused: true }
  }

  const mediaIds = uniqueMediaIds(input.mediaIds)
  const drafts = await resolveChatDrafts(runtime, actorUserId, mediaIds)
  if (!drafts.ok) return { ok: false, reason: drafts.reason }

  const send = decideSend({
    member: true,
    body: input.body,
    attachmentCount: drafts.rows.length,
  })
  if (!send.ok) return { ok: false, reason: send.reason }

  if (gate.conversation.kind === 'dm') {
    const otherUserId = otherDmUserIdFromPair(gate.conversation, actorUserId)
    if (!otherUserId) return { ok: false, reason: 'refused' }
    const facts = await loadMessagingFacts(runtime, actorUserId, otherUserId)
    const dmSend = decideDmSend(facts)
    if (!dmSend.ok) return { ok: false, reason: 'refused' }
  } else {
    const actorPrefs = await runtime.withTx((tx) => tx.findPrefs(actorUserId))
    if (actorPrefs?.chatDisabledAt) return { ok: false, reason: 'refused' }
  }

  const allowed = await rateOk(
    runtime,
    `chat-send:${actorUserId}`,
    CHAT_SEND_RATE_LIMIT,
    CHAT_SEND_RATE_WINDOW_SEC,
  )
  if (!allowed) return { ok: false, reason: 'rate_limited' }

  const body = input.body.trim()
  const now = runtime.now()
  let written:
    | { ok: false; reason: 'not_member' | 'refused' }
    | {
        ok: true
        conversation: ChatConversationRecord
        message: ChatMessageRecord
        reused: boolean
        memberUserIds?: string[]
      }
  try {
    written = await runtime.withTx(async (tx) => {
      const conversation = await tx.lockConversation(conversationId)
      if (!conversation) return { ok: false as const, reason: 'not_member' as const }
      const member = await activeMember(tx, conversationId, actorUserId)
      if (!member) return { ok: false as const, reason: 'not_member' as const }
      if (conversation.closedAt) return { ok: false as const, reason: 'refused' as const }

      const again = await tx.findMessageByClientKey(conversationId, actorUserId, clientKey)
      const allocated = nextSeq(
        conversation.lastSeq,
        clientKey,
        again?.clientKey ?? null,
      )
      if (allocated.reused) {
        if (!again) return { ok: false as const, reason: 'refused' as const }
        return { ok: true as const, conversation, message: again, reused: true as const }
      }

      const lockOrder = [...drafts.rows].sort((a, b) => a.mediaId.localeCompare(b.mediaId))
      for (const draft of lockOrder) {
        await tx.lockMediaBind(draft.mediaId)
        const stillDraft = runtime.findChatDraftMedia
          ? await runtime.findChatDraftMedia(actorUserId, draft.mediaId)
          : null
        if (!stillDraft || (await tx.findAttachmentByMediaId(draft.mediaId))) {
          return { ok: false as const, reason: 'refused' as const }
        }
      }

      const seq = await tx.bumpLastSeq(conversationId, previewText(body), now)
      if (seq !== allocated.seq) {
        throw new Error('chat seq mismatch')
      }
      const message: ChatMessageRecord = {
        id: runtime.newId('chmsg'),
        conversationId,
        seq,
        senderId: actorUserId,
        body,
        clientKey,
        deletedAt: null,
        createdAt: now,
      }
      const inserted = await tx.insertMessage(message)
      if (inserted === 'conflict') {
        throw new Error('chat message client key conflict')
      }
      for (const draft of drafts.rows) {
        const already = await tx.findAttachmentByMediaId(draft.mediaId)
        if (already) throw new Error('chat attachment already bound')
        const attachment: ChatAttachmentRecord = {
          id: runtime.newId('cha'),
          messageId: message.id,
          mediaId: draft.mediaId,
          mime: draft.mime,
          byteSize: draft.byteSize,
          name: draft.name,
        }
        const attached = await tx.insertAttachment(attachment)
        if (attached === 'conflict') throw new Error('chat attachment already bound')
      }
      const memberUserIds = await tx.listActiveMemberUserIds(conversationId)
      return {
        ok: true as const,
        conversation: { ...conversation, lastSeq: message.seq },
        message,
        reused: false as const,
        memberUserIds,
      }
    })
  } catch {
    const raced = await runtime.withTx((tx) =>
      tx.findMessageByClientKey(conversationId, actorUserId, clientKey),
    )
    if (!raced) return { ok: false, reason: 'refused' }
    return { ok: true, message: raced, reused: true }
  }

  if (!written.ok) return written
  if (!written.reused && runtime.markChatMediaBound) {
    for (const draft of drafts.rows) {
      try {
        await runtime.markChatMediaBound(draft.mediaId)
      } catch (error) {
        console.error('[chat] bind context rewrite failed', error)
      }
    }
  }
  if (!written.reused && written.memberUserIds) {
    await publishMessage(
      runtime,
      written.conversation,
      written.message,
      written.memberUserIds,
    )
  }
  return { ok: true, message: written.message, reused: written.reused }
}

function staffQueue(gate: ChatStaffGate): boolean {
  return decideChatQueueAccess({
    isAppAdmin: Boolean(gate.isAppAdmin),
    canAccessAdminChat: Boolean(gate.canManageChat),
  })
}

function snapshotRow(row: ChatMessageRecord): ChatReportSnapshotMessage {
  return {
    id: row.id,
    seq: row.seq,
    senderId: row.senderId,
    body: row.deletedAt ? '' : row.body,
    deleted: row.deletedAt != null,
  }
}

export async function listMessagesWith(
  runtime: ChatRuntime,
  input: ListMessagesInput,
): Promise<ListMessagesResult> {
  const actorUserId = input.actorUserId.trim()
  const conversationId = input.conversationId.trim()
  if (!actorUserId || !conversationId) return { ok: false, reason: 'not_member' }
  // Staff flags never open a thread the actor does not belong to.

  return runtime.withTx(async (tx) => {
    const conversation = await tx.findConversation(conversationId)
    if (!conversation) return { ok: false, reason: 'not_member' }
    const member = await activeMember(tx, conversationId, actorUserId)
    if (!member) return { ok: false, reason: 'not_member' }
    const limit = clampMessagePageLimit(input.limit)
    const beforeSeq =
      input.beforeSeq != null && Number.isFinite(input.beforeSeq)
        ? Math.trunc(input.beforeSeq)
        : undefined
    const rows = await tx.listVisibleMessages(conversationId, member.firstVisibleSeq, {
      beforeSeq,
      limit: limit + 1,
    })
    const inWindow = rows.filter(
      (row) =>
        seqVisible(row.seq, member.firstVisibleSeq) &&
        (beforeSeq == null || row.seq < beforeSeq),
    )
    const hasMore = inWindow.length > limit
    const visible = hasMore ? inWindow.slice(inWindow.length - limit) : inWindow
    const attachments = await tx.listAttachmentsForMessages(visible.map((row) => row.id))
    const byMessage = new Map<string, ChatAttachmentRecord[]>()
    for (const row of attachments) {
      const list = byMessage.get(row.messageId) ?? []
      list.push(row)
      byMessage.set(row.messageId, list)
    }
    const messages: ChatMessageWithAttachments[] = visible.map((row) => ({
      ...row,
      attachments: row.deletedAt ? [] : (byMessage.get(row.id) ?? []),
    }))
    const members = await tx.listActiveMembers(conversationId)
    const other =
      conversation.kind === 'dm'
        ? members.find((row) => row.userId !== actorUserId) ?? null
        : null
    return {
      ok: true,
      messages,
      conversation,
      member,
      members,
      otherLastReadSeq: other ? other.lastReadSeq : null,
      hasMore,
    }
  })
}

function inboxTime(value: Date | null): number {
  return value ? value.getTime() : 0
}

function otherDmUserId(
  conversation: ChatConversationRecord,
  actorUserId: string,
): string | null {
  if (conversation.kind !== 'dm') return null
  if (conversation.userLow === actorUserId) return conversation.userHigh
  if (conversation.userHigh === actorUserId) return conversation.userLow
  return conversation.userLow === actorUserId
    ? conversation.userHigh
    : conversation.userLow
}

export async function listInboxWith(
  runtime: ChatRuntime,
  input: ListInboxInput,
): Promise<ListInboxResult> {
  const actorUserId = input.actorUserId.trim()
  const forUserId = (input.forUserId ?? actorUserId).trim()
  if (!actorUserId) return { ok: true, rows: [] }
  if (forUserId !== actorUserId) return { ok: false, reason: 'not_member' }
  // Staff flags never list another member's conversations.

  return runtime.withTx(async (tx) => {
    const memberships = await tx.listMembershipsForUser(actorUserId)
    const rows: ChatInboxRow[] = []
    const sortAt = new Map<string, Date | null>()
    for (const member of memberships) {
      if (!isActiveMember(member.leftAt)) continue
      const conversation = await tx.findConversation(member.conversationId)
      if (!conversation) continue
      const tombstones = await tx.listTombstoneSeqs(
        conversation.id,
        member.firstVisibleSeq,
      )
      const shown = inboxPreview({
        lastSeq: conversation.lastSeq,
        firstVisibleSeq: member.firstVisibleSeq,
        lastPreview: conversation.lastPreview,
        lastMessageAt: conversation.lastMessageAt,
        tombstones,
      })
      sortAt.set(conversation.id, shown.lastMessageAt ?? member.joinedAt)
      rows.push({
        conversationId: conversation.id,
        kind: conversation.kind,
        title: conversation.title,
        otherUserId: otherDmUserId(conversation, actorUserId),
        lastPreview: shown.lastPreview,
        lastMessageAt: shown.lastMessageAt,
        unread: unreadCount({
          lastSeq: conversation.lastSeq,
          lastReadSeq: member.lastReadSeq,
          tombstones,
          firstVisibleSeq: member.firstVisibleSeq,
        }),
      })
    }
    rows.sort((a, b) => {
      const byTime =
        inboxTime(sortAt.get(b.conversationId) ?? null) -
        inboxTime(sortAt.get(a.conversationId) ?? null)
      if (byTime !== 0) return byTime
      return b.conversationId.localeCompare(a.conversationId)
    })
    return { ok: true, rows }
  })
}

export async function markReadWith(
  runtime: ChatRuntime,
  input: MarkReadInput,
): Promise<MarkReadResult> {
  const actorUserId = input.actorUserId.trim()
  const conversationId = input.conversationId.trim()
  if (!actorUserId || !conversationId) return { ok: false, reason: 'not_member' }

  return runtime.withTx(async (tx) => {
    const conversation = await tx.lockConversation(conversationId)
    if (!conversation) return { ok: false, reason: 'not_member' }
    const member = await activeMember(tx, conversationId, actorUserId)
    if (!member) return { ok: false, reason: 'not_member' }
    const requested =
      input.lastReadSeq == null ? conversation.lastSeq : input.lastReadSeq
    const next = clampLastReadSeq(
      conversation.lastSeq,
      requested,
      member.lastReadSeq,
    )
    if (next !== member.lastReadSeq) {
      await tx.updateLastReadSeq(conversationId, actorUserId, next)
    }
    const tombstones = await tx.listTombstoneSeqs(
      conversationId,
      member.firstVisibleSeq,
    )
    return {
      ok: true,
      lastReadSeq: next,
      unread: unreadCount({
        lastSeq: conversation.lastSeq,
        lastReadSeq: next,
        tombstones,
        firstVisibleSeq: member.firstVisibleSeq,
      }),
    }
  })
}

export async function reportMessageWith(
  runtime: ChatRuntime,
  input: ReportMessageInput,
): Promise<ReportMessageResult> {
  const actorUserId = input.actorUserId.trim()
  const messageId = input.messageId.trim()
  if (!actorUserId || !messageId) return { ok: false, reason: 'not_member' }
  const decided = decideReportReason(input.reason)
  if (!decided.ok) return { ok: false, reason: 'refused' }
  const reason = decided.reason

  const gate = await runtime.withTx(async (tx) => {
    const message = await tx.findMessage(messageId)
    if (!message) return 'not_member' as const
    const member = await activeMember(tx, message.conversationId, actorUserId)
    if (!member || !seqVisible(message.seq, member.firstVisibleSeq)) {
      return 'not_member' as const
    }
    if (await tx.hasOpenReportBy(actorUserId, message.id)) return 'refused' as const
    return 'ok' as const
  })
  if (gate !== 'ok') return { ok: false, reason: gate }

  const allowed = await rateOk(
    runtime,
    `chat-report:${actorUserId}`,
    CHAT_REPORT_RATE_LIMIT,
    CHAT_REPORT_RATE_WINDOW_SEC,
  )
  if (!allowed) return { ok: false, reason: 'rate_limited' }

  return runtime.withTx(async (tx) => {
    const message = await tx.findMessage(messageId)
    if (!message) return { ok: false, reason: 'not_member' }
    const member = await activeMember(tx, message.conversationId, actorUserId)
    if (!member) return { ok: false, reason: 'not_member' }
    if (!seqVisible(message.seq, member.firstVisibleSeq)) {
      return { ok: false, reason: 'not_member' }
    }
    if (await tx.hasOpenReportBy(actorUserId, message.id)) {
      return { ok: false, reason: 'refused' }
    }

    const visible = await tx.listVisibleMessages(
      message.conversationId,
      member.firstVisibleSeq,
      { beforeSeq: message.seq, limit: CHAT_REPORT_PRECEDING },
    )
    const preceding = precedingVisibleMessages(
      visible,
      message.seq,
      member.firstVisibleSeq,
    )
    const snapshot = [...preceding, message].map(snapshotRow)
    const report: ChatReportRecord = {
      id: runtime.newId('chr'),
      reporterId: actorUserId,
      messageId: message.id,
      reason,
      status: 'open',
      snapshot: JSON.stringify(snapshot),
      senderId: message.senderId,
      createdAt: runtime.now(),
      resolvedAt: null,
    }
    const inserted = await tx.insertReport(report)
    if (inserted === 'conflict') return { ok: false, reason: 'refused' }
    return { ok: true, report }
  })
}

export async function tombstoneMessageWith(
  runtime: ChatRuntime,
  input: TombstoneMessageInput,
): Promise<TombstoneMessageResult> {
  const actorUserId = input.actorUserId.trim()
  const messageId = input.messageId.trim()
  if (!actorUserId || !messageId) return { ok: false, reason: 'refused' }

  const written = await runtime.withTx(async (tx) => {
    const message = await tx.findMessage(messageId)
    if (!message) return { ok: false as const, reason: 'refused' as const, writes: 0 }
    const member = await activeMember(tx, message.conversationId, actorUserId)
    const isSender = message.senderId === actorUserId
    const senderActive = Boolean(
      member && seqVisible(message.seq, member.firstVisibleSeq),
    )
    const isStaff = staffQueue(input)
    const hasOpenReport = await tx.hasOpenReportForMessage(message.id)
    const decision = decideTombstone({ isSender, isStaff, hasOpenReport, senderActive })
    if (!decision.ok) {
      return {
        ok: false as const,
        reason: member || isStaff ? ('refused' as const) : ('not_member' as const),
        writes: 0,
      }
    }
    if (!(isSender && senderActive) && !isStaff) {
      return { ok: false as const, reason: 'not_member' as const, writes: 0 }
    }
    if (message.deletedAt) {
      return {
        ok: true as const,
        message,
        conversationId: message.conversationId,
        seq: message.seq,
        writes: 0,
        mediaIds: [] as string[],
      }
    }
    const tombstoned = await tx.tombstoneMessage(message.id, runtime.now())
    if (!tombstoned) return { ok: false as const, reason: 'refused' as const, writes: 0 }
    const conversation = await tx.findConversation(message.conversationId)
    if (conversation && conversation.lastSeq === message.seq) {
      await tx.updateLastPreview(conversation.id, '')
    }
    const attachments = await tx.listAttachmentsForMessages([message.id])
    return {
      ok: true as const,
      message: tombstoned,
      conversationId: message.conversationId,
      seq: message.seq,
      writes: 1,
      mediaIds: attachments.map((row) => row.mediaId),
    }
  })

  if (!written.ok) return { ok: false, reason: written.reason }
  if (written.writes > 0 && runtime.removeMedia) {
    for (const mediaId of written.mediaIds) {
      try {
        await runtime.removeMedia(mediaId)
      } catch (error) {
        console.error('[chat] tombstone media delete failed', error)
      }
    }
  }
  if (written.writes > 0) {
    try {
      const members = await runtime.withTx((tx) =>
        tx.listActiveMemberUserIds(written.conversationId),
      )
      const conversation = await runtime.withTx((tx) =>
        tx.findConversation(written.conversationId),
      )
      if (conversation) {
        await publishMessage(runtime, conversation, written.message, members)
      }
    } catch (error) {
      console.error('[chat] tombstone publish failed', error)
    }
  }
  return { ok: true, message: written.message }
}

export async function listChatReportsWith(
  runtime: ChatRuntime,
  input: ListChatReportsInput,
): Promise<ListChatReportsResult> {
  if (!staffQueue(input)) return { ok: false, reason: 'refused' }
  const limit = clampReportListLimit(input.limit)
  const reports = await runtime.withTx((tx) => tx.listReports(limit))
  reports.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  return { ok: true, reports }
}

export async function resolveChatReportWith(
  runtime: ChatRuntime,
  input: ResolveChatReportInput,
): Promise<ResolveChatReportResult> {
  if (!staffQueue(input)) return { ok: false, reason: 'refused' }
  const reportId = input.reportId.trim()
  if (!reportId) return { ok: false, reason: 'refused' }
  const status = input.status === 'resolved' ? 'resolved' : 'open'

  return runtime.withTx(async (tx) => {
    const current = await tx.findReport(reportId)
    if (!current) return { ok: false, reason: 'refused' }
    if (status === 'open') {
      return { ok: true, report: current }
    }
    if (current.status === 'resolved') {
      return { ok: true, report: current }
    }
    const next: ChatReportRecord = {
      ...current,
      status: 'resolved',
      snapshot: '[]',
      resolvedAt: runtime.now(),
    }
    await tx.updateReport(next)
    return { ok: true, report: next }
  })
}

async function groupCap(runtime: ChatRuntime): Promise<number> {
  if (!runtime.groupCap) return CHAT_GROUP_CAP_DEFAULT
  try {
    const cap = await runtime.groupCap()
    if (!Number.isFinite(cap) || cap < 1) return CHAT_GROUP_CAP_DEFAULT
    return Math.min(10_000, Math.trunc(cap))
  } catch {
    return CHAT_GROUP_CAP_DEFAULT
  }
}

async function actorChatDisabled(
  runtime: ChatRuntime,
  actorUserId: string,
): Promise<boolean> {
  const prefs = await runtime.withTx((tx) => tx.findPrefs(actorUserId))
  return Boolean(prefs?.chatDisabledAt)
}

function isGroupAdmin(
  conversation: ChatConversationRecord,
  actorUserId: string,
): boolean {
  return conversation.kind === 'group' && conversation.adminUserId === actorUserId
}

export async function createGroupWith(
  runtime: ChatRuntime,
  input: CreateGroupInput,
): Promise<CreateGroupResult> {
  const actorUserId = input.actorUserId.trim()
  const title = decideGroupTitle(input.title)
  if (!actorUserId || !title.ok) return { ok: false, reason: 'refused' }
  if (await actorChatDisabled(runtime, actorUserId)) {
    return { ok: false, reason: 'refused' }
  }

  const allowed = await rateOk(
    runtime,
    `chat-create:${actorUserId}`,
    await createDailyCap(runtime),
    CHAT_CREATE_RATE_WINDOW_SEC,
  )
  if (!allowed) return { ok: false, reason: 'rate_limited' }

  const now = runtime.now()
  const conversation: ChatConversationRecord = {
    id: runtime.newId('cht'),
    kind: 'group',
    userLow: null,
    userHigh: null,
    title: title.title,
    adminUserId: actorUserId,
    lastSeq: 0,
    lastPreview: '',
    lastMessageAt: null,
    closedAt: null,
    createdAt: now,
  }
  const member: ChatMemberRecord = {
    id: runtime.newId('chm'),
    conversationId: conversation.id,
    userId: actorUserId,
    joinedAt: now,
    leftAt: null,
    firstVisibleSeq: 1,
    lastReadSeq: 0,
  }

  try {
    await runtime.withTx(async (tx) => {
      const inserted = await tx.insertConversation(conversation)
      if (inserted === 'conflict') throw new Error('chat group insert conflict')
      await tx.insertMember(member)
    })
  } catch {
    return { ok: false, reason: 'refused' }
  }
  return { ok: true, conversation }
}

export async function renameGroupWith(
  runtime: ChatRuntime,
  input: RenameGroupInput,
): Promise<RenameGroupResult> {
  const actorUserId = input.actorUserId.trim()
  const conversationId = input.conversationId.trim()
  const title = decideGroupTitle(input.title)
  if (!actorUserId || !conversationId) return { ok: false, reason: 'not_member' }
  if (!title.ok) return { ok: false, reason: 'refused' }

  const allowed = await rateOk(
    runtime,
    `chat-send:${actorUserId}`,
    CHAT_SEND_RATE_LIMIT,
    CHAT_SEND_RATE_WINDOW_SEC,
  )
  if (!allowed) return { ok: false, reason: 'rate_limited' }

  return runtime.withTx(async (tx) => {
    const conversation = await tx.lockConversation(conversationId)
    if (!conversation || conversation.kind !== 'group') {
      return { ok: false, reason: 'not_member' }
    }
    const member = await activeMember(tx, conversationId, actorUserId)
    if (!member) return { ok: false, reason: 'not_member' }
    if (conversation.closedAt || !isGroupAdmin(conversation, actorUserId)) {
      return { ok: false, reason: 'refused' }
    }
    const next = { ...conversation, title: title.title }
    await tx.updateConversation(next)
    return { ok: true, conversation: next }
  })
}

export async function addGroupMemberWith(
  runtime: ChatRuntime,
  input: AddGroupMemberInput,
): Promise<AddGroupMemberResult> {
  const actorUserId = input.actorUserId.trim()
  const conversationId = input.conversationId.trim()
  const userId = input.userId.trim()
  if (!actorUserId || !conversationId) return { ok: false, reason: 'not_member' }
  if (!userId || userId === actorUserId) return { ok: false, reason: 'refused' }
  if (runtime.userExists) {
    try {
      if (!(await runtime.userExists(userId))) return { ok: false, reason: 'refused' }
    } catch {
      return { ok: false, reason: 'refused' }
    }
  }

  const gate = await runtime.withTx(async (tx) => {
    const conversation = await tx.findConversation(conversationId)
    const actor = conversation
      ? await activeMember(tx, conversationId, actorUserId)
      : null
    return { conversation, actor }
  })
  if (!gate.conversation || !gate.actor) return { ok: false, reason: 'not_member' }
  if (gate.conversation.kind !== 'group') return { ok: false, reason: 'refused' }
  if (gate.conversation.closedAt || !isGroupAdmin(gate.conversation, actorUserId)) {
    return { ok: false, reason: 'refused' }
  }

  const facts = await loadMessagingFacts(runtime, actorUserId, userId)
  const allowed = await rateOk(
    runtime,
    `chat-send:${actorUserId}`,
    CHAT_SEND_RATE_LIMIT,
    CHAT_SEND_RATE_WINDOW_SEC,
  )
  if (!allowed) return { ok: false, reason: 'rate_limited' }

  const cap = await groupCap(runtime)
  const now = runtime.now()

  return runtime.withTx(async (tx) => {
    const conversation = await tx.lockConversation(conversationId)
    if (!conversation || conversation.kind !== 'group') {
      return { ok: false, reason: 'not_member' }
    }
    const actor = await activeMember(tx, conversationId, actorUserId)
    if (!actor) return { ok: false, reason: 'not_member' }
    if (conversation.closedAt || !isGroupAdmin(conversation, actorUserId)) {
      return { ok: false, reason: 'refused' }
    }
    const existing = await tx.findMember(conversationId, userId)
    if (existing && isActiveMember(existing.leftAt)) {
      return { ok: false, reason: 'refused' }
    }
    const active = await tx.listActiveMembers(conversationId)
    const decision = groupAddDoorReason(
      decideGroupAdd({
        ...facts,
        memberCount: active.length,
        cap,
        lastSeq: conversation.lastSeq,
      }),
    )
    if (!decision.ok) return { ok: false, reason: 'refused' }

    if (existing) {
      const next: ChatMemberRecord = {
        ...existing,
        joinedAt: now,
        leftAt: null,
        firstVisibleSeq: decision.firstVisibleSeq,
        lastReadSeq: conversation.lastSeq,
      }
      await tx.updateMember(next)
      return { ok: true, member: next }
    }

    const member: ChatMemberRecord = {
      id: runtime.newId('chm'),
      conversationId,
      userId,
      joinedAt: now,
      leftAt: null,
      firstVisibleSeq: decision.firstVisibleSeq,
      lastReadSeq: conversation.lastSeq,
    }
    await tx.insertMember(member)
    return { ok: true, member }
  })
}

export async function removeGroupMemberWith(
  runtime: ChatRuntime,
  input: RemoveGroupMemberInput,
): Promise<RemoveGroupMemberResult> {
  const actorUserId = input.actorUserId.trim()
  const conversationId = input.conversationId.trim()
  const userId = input.userId.trim()
  if (!actorUserId || !conversationId) return { ok: false, reason: 'not_member' }
  if (!userId || userId === actorUserId) return { ok: false, reason: 'refused' }

  const allowed = await rateOk(
    runtime,
    `chat-send:${actorUserId}`,
    CHAT_SEND_RATE_LIMIT,
    CHAT_SEND_RATE_WINDOW_SEC,
  )
  if (!allowed) return { ok: false, reason: 'rate_limited' }

  return runtime.withTx(async (tx) => {
    const conversation = await tx.lockConversation(conversationId)
    if (!conversation || conversation.kind !== 'group') {
      return { ok: false, reason: 'not_member' }
    }
    const actor = await activeMember(tx, conversationId, actorUserId)
    if (!actor) return { ok: false, reason: 'not_member' }
    if (conversation.closedAt || !isGroupAdmin(conversation, actorUserId)) {
      return { ok: false, reason: 'refused' }
    }
    const target = await activeMember(tx, conversationId, userId)
    if (!target) return { ok: false, reason: 'refused' }
    await tx.updateMember({ ...target, leftAt: runtime.now() })
    return { ok: true }
  })
}

export async function leaveGroupWith(
  runtime: ChatRuntime,
  input: LeaveGroupInput,
): Promise<LeaveGroupResult> {
  const actorUserId = input.actorUserId.trim()
  const conversationId = input.conversationId.trim()
  if (!actorUserId || !conversationId) return { ok: false, reason: 'not_member' }

  const allowed = await rateOk(
    runtime,
    `chat-send:${actorUserId}`,
    CHAT_SEND_RATE_LIMIT,
    CHAT_SEND_RATE_WINDOW_SEC,
  )
  if (!allowed) return { ok: false, reason: 'rate_limited' }

  return runtime.withTx(async (tx) => {
    const conversation = await tx.lockConversation(conversationId)
    if (!conversation || conversation.kind !== 'group') {
      return { ok: false, reason: 'not_member' }
    }
    const actor = await activeMember(tx, conversationId, actorUserId)
    if (!actor) return { ok: false, reason: 'not_member' }
    if (conversation.closedAt) return { ok: false, reason: 'refused' }

    await tx.updateMember({ ...actor, leftAt: runtime.now() })
    const remaining = await tx.listActiveMembers(conversationId)
    if (remaining.length === 0) {
      const closed = {
        ...conversation,
        closedAt: runtime.now(),
      }
      await tx.updateConversation(closed)
      return { ok: true, closed: true, adminUserId: conversation.adminUserId }
    }
    if (conversation.adminUserId === actorUserId) {
      const promoted = nextGroupAdmin(remaining)
      if (!promoted) return { ok: false, reason: 'refused' }
      const next = { ...conversation, adminUserId: promoted }
      await tx.updateConversation(next)
      return { ok: true, closed: false, adminUserId: promoted }
    }
    return {
      ok: true,
      closed: false,
      adminUserId: conversation.adminUserId,
    }
  })
}

function ownPrefs(row: { dmPolicy: string; chatDisabledAt: Date | null } | null): ChatOwnPrefs {
  return {
    dmPolicy: normalizeDmPolicy(row?.dmPolicy),
    chatDisabled: Boolean(row?.chatDisabledAt),
  }
}

export async function getOwnChatPrefsWith(
  runtime: ChatRuntime,
  input: { actorUserId: string },
): Promise<GetOwnChatPrefsResult> {
  const actorUserId = input.actorUserId.trim()
  if (!actorUserId) return { ok: false, reason: 'refused' }
  const row = await runtime.withTx((tx) => tx.findPrefs(actorUserId))
  return { ok: true, prefs: ownPrefs(row) }
}

/** Member write for who may start a DM. Keeps any staff `chatDisabledAt`. */
export async function setDmPolicyWith(
  runtime: ChatRuntime,
  input: SetDmPolicyInput,
): Promise<SetDmPolicyResult> {
  const actorUserId = input.actorUserId.trim()
  if (!actorUserId) return { ok: false, reason: 'refused' }
  const decided = decideDmPolicyWrite(input.dmPolicy)
  if (!decided.ok) return { ok: false, reason: 'refused' }
  const allowed = await rateOk(
    runtime,
    `chat-prefs:${actorUserId}`,
    CHAT_PREFS_RATE_LIMIT,
    CHAT_PREFS_RATE_WINDOW_SEC,
  )
  if (!allowed) return { ok: false, reason: 'rate_limited' }
  return runtime.withTx(async (tx) => {
    const current = await tx.findPrefs(actorUserId)
    const next = {
      userId: actorUserId,
      dmPolicy: decided.dmPolicy,
      chatDisabledAt: current?.chatDisabledAt ?? null,
    }
    await tx.upsertPrefs(next)
    return { ok: true as const, prefs: ownPrefs(next) }
  })
}

/** Staff write. Sets or clears `chatDisabledAt` and keeps the member’s DM policy. */
export async function setChatDisabledWith(
  runtime: ChatRuntime,
  input: SetChatDisabledInput,
): Promise<SetChatDisabledResult> {
  if (!staffQueue(input)) return { ok: false, reason: 'refused' }
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'refused' }
  return runtime.withTx(async (tx) => {
    if (!(await tx.hasReportForSender(userId))) {
      return { ok: false as const, reason: 'refused' as const }
    }
    const current = await tx.findPrefs(userId)
    const chatDisabledAt = input.disabled
      ? (current?.chatDisabledAt ?? runtime.now())
      : null
    await tx.upsertPrefs({
      userId,
      dmPolicy: normalizeDmPolicy(current?.dmPolicy),
      chatDisabledAt,
    })
    return { ok: true as const, userId, chatDisabledAt }
  })
}

export async function listChatDisabledWith(
  runtime: ChatRuntime,
  input: ListChatDisabledInput,
): Promise<ListChatDisabledResult> {
  if (!staffQueue(input)) return { ok: false, reason: 'refused' }
  const userIds = [...new Set(input.userIds.map((id) => id.trim()).filter(Boolean))]
  if (userIds.length === 0) return { ok: true, disabledUserIds: [] }
  const disabledUserIds = await runtime.withTx((tx) => tx.listDisabledUserIds(userIds))
  return { ok: true, disabledUserIds }
}

/** Composer image library: own unbound `chat-draft` uploads only. */
export async function listChatDraftLibraryWith(
  runtime: ChatRuntime,
  input: { actorUserId: string },
): Promise<ListChatDraftLibraryResult> {
  const actorUserId = input.actorUserId.trim()
  if (!actorUserId || !runtime.listOwnMediaContexts) return { ok: false, reason: 'refused' }
  let owned: { mediaId: string; context: string }[] = []
  try {
    owned = await runtime.listOwnMediaContexts(actorUserId)
  } catch {
    return { ok: false, reason: 'refused' }
  }
  const drafts = owned.filter((row) => row.context.trim() === CHAT_DRAFT_CONTEXT)
  const bound = new Set(
    await runtime.withTx((tx) => tx.listBoundMediaIds(drafts.map((row) => row.mediaId))),
  )
  return { ok: true, mediaIds: chatDraftLibraryIds(drafts, bound) }
}

/**
 * Deletes old unbound `chat-draft` files. Each delete holds the same bind
 * lock as send and re-checks the binding right before `removeMedia`.
 */
export async function sweepChatDraftsWith(
  runtime: ChatRuntime,
  input: {
    drafts: readonly { mediaId: string; createdAt: Date }[]
    now: Date
    removeMedia: (mediaId: string) => Promise<void>
  },
): Promise<{ deleted: number }> {
  const ids = input.drafts.map((row) => row.mediaId)
  const bound = new Set(await runtime.withTx((tx) => tx.listBoundMediaIds(ids)))
  const drop = unboundChatDraftIds(input.drafts, bound, input.now)
  let deleted = 0
  for (const mediaId of drop) {
    try {
      const removed = await runtime.withTx(async (tx) => {
        await tx.lockMediaBind(mediaId)
        const boundNow = new Set(await tx.listBoundMediaIds([mediaId]))
        if (chatDraftIdsStillUnbound([mediaId], boundNow).length === 0) return false
        await input.removeMedia(mediaId)
        return true
      })
      if (removed) deleted += 1
    } catch (error) {
      console.error('[chat] draft sweep delete failed', error)
    }
  }
  return { deleted }
}
