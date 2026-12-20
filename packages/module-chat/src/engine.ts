/**
 * Direct-message store flow. Persistence is injected so tests do not need Postgres.
 * Decisions stay in rules.ts.
 */

import {
  decideSend,
  dmPair,
  isActiveMember,
  markRead as clampLastReadSeq,
  nextSeq,
  previewText,
  seqVisible,
  unreadCount,
} from './rules'
import type {
  ChatConversationRecord,
  ChatInboxRow,
  ChatMemberRecord,
  ChatMessageRecord,
  ChatPublishPayload,
  ChatRuntime,
  ChatTx,
  ListInboxInput,
  ListInboxResult,
  ListMessagesInput,
  ListMessagesResult,
  MarkReadInput,
  MarkReadResult,
  OpenOrCreateDmInput,
  OpenOrCreateDmResult,
  SendMessageInput,
  SendMessageResult,
} from './types'

export const CHAT_SEND_RATE_LIMIT = 30
export const CHAT_SEND_RATE_WINDOW_SEC = 60
export const CHAT_CREATE_RATE_LIMIT = 20
export const CHAT_CREATE_RATE_WINDOW_SEC = 86_400
export const CHAT_MESSAGE_EVENT = 'chat.message'

function userChannel(userId: string): string {
  return `user:${userId}`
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

export async function openOrCreateDmWith(
  runtime: ChatRuntime,
  input: OpenOrCreateDmInput,
): Promise<OpenOrCreateDmResult> {
  const actorUserId = input.actorUserId.trim()
  const otherUserId = input.otherUserId.trim()
  const pair = dmPair(actorUserId, otherUserId)
  if (!pair.ok) return { ok: false, reason: 'refused' }

  const existing = await runtime.withTx(async (tx) => tx.findDm(pair.low, pair.high))
  if (existing) {
    const member = await runtime.withTx((tx) =>
      activeMember(tx, existing.id, actorUserId),
    )
    if (!member) return { ok: false, reason: 'refused' }
    return { ok: true, conversation: existing, created: false }
  }

  const allowed = await rateOk(
    runtime,
    `chat-create:${actorUserId}`,
    CHAT_CREATE_RATE_LIMIT,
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
  const send = decideSend({
    member: Boolean(gate.member),
    body: input.body,
    attachmentCount: 0,
  })
  if (!send.ok) return { ok: false, reason: send.reason }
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

export async function listMessagesWith(
  runtime: ChatRuntime,
  input: ListMessagesInput,
): Promise<ListMessagesResult> {
  const actorUserId = input.actorUserId.trim()
  const conversationId = input.conversationId.trim()
  if (!actorUserId || !conversationId) return { ok: false, reason: 'not_member' }

  return runtime.withTx(async (tx) => {
    const conversation = await tx.findConversation(conversationId)
    if (!conversation) return { ok: false, reason: 'not_member' }
    const member = await activeMember(tx, conversationId, actorUserId)
    if (!member) return { ok: false, reason: 'not_member' }
    const rows = await tx.listVisibleMessages(conversationId, member.firstVisibleSeq)
    const members = await tx.listActiveMembers(conversationId)
    const other =
      conversation.kind === 'dm'
        ? members.find((row) => row.userId !== actorUserId) ?? null
        : null
    return {
      ok: true,
      messages: rows.filter((row) => seqVisible(row.seq, member.firstVisibleSeq)),
      conversation,
      member,
      otherLastReadSeq: other ? other.lastReadSeq : null,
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
  if (!actorUserId) return { ok: true, rows: [] }

  return runtime.withTx(async (tx) => {
    const memberships = await tx.listMembershipsForUser(actorUserId)
    const rows: ChatInboxRow[] = []
    for (const member of memberships) {
      if (!isActiveMember(member.leftAt)) continue
      const conversation = await tx.findConversation(member.conversationId)
      if (!conversation) continue
      const tombstones = await tx.listTombstoneSeqs(
        conversation.id,
        member.firstVisibleSeq,
      )
      rows.push({
        conversationId: conversation.id,
        kind: conversation.kind,
        title: conversation.title,
        otherUserId: otherDmUserId(conversation, actorUserId),
        lastPreview: conversation.lastPreview,
        lastMessageAt: conversation.lastMessageAt,
        lastSeq: conversation.lastSeq,
        lastReadSeq: member.lastReadSeq,
        unread: unreadCount({
          lastSeq: conversation.lastSeq,
          lastReadSeq: member.lastReadSeq,
          tombstones,
          firstVisibleSeq: member.firstVisibleSeq,
        }),
      })
    }
    rows.sort((a, b) => {
      const byTime = inboxTime(b.lastMessageAt) - inboxTime(a.lastMessageAt)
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
