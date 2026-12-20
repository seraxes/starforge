/**
 * In-memory Chat tables for unit tests. Same engine as the Postgres store.
 */

import { randomUUID } from 'node:crypto'

import {
  listInboxWith,
  listMessagesWith,
  markReadWith,
  openOrCreateDmWith,
  sendMessageWith,
} from './engine'
import { isActiveMember, seqVisible } from './rules'
import type {
  ChatConversationRecord,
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

export type ChatPublishedEvent = {
  channel: string
  type: string
  payload: ChatPublishPayload
}

function pairKey(low: string, high: string): string {
  return `${low}\0${high}`
}

function memberKey(conversationId: string, userId: string): string {
  return `${conversationId}\0${userId}`
}

function clientKeyOf(conversationId: string, senderId: string, clientKey: string): string {
  return `${conversationId}\0${senderId}\0${clientKey}`
}

export function createChatMemory(opts?: {
  newId?: (prefix: string) => string
  now?: () => Date
  publishFails?: boolean
  consume?: ChatRuntime['consume']
}): {
  openOrCreateDm: (input: OpenOrCreateDmInput) => Promise<OpenOrCreateDmResult>
  sendMessage: (input: SendMessageInput) => Promise<SendMessageResult>
  listMessages: (input: ListMessagesInput) => Promise<ListMessagesResult>
  listInbox: (input: ListInboxInput) => Promise<ListInboxResult>
  markRead: (input: MarkReadInput) => Promise<MarkReadResult>
  conversation: (id: string) => ChatConversationRecord | null
  member: (conversationId: string, userId: string) => ChatMemberRecord | null
  setLastSeq: (conversationId: string, lastSeq: number) => void
  setLastReadSeq: (conversationId: string, userId: string, lastReadSeq: number) => void
  tombstone: (conversationId: string, seq: number) => void
  leave: (conversationId: string, userId: string) => void
  setFirstVisibleSeq: (conversationId: string, userId: string, firstVisibleSeq: number) => void
  insertGroup: (input: {
    title: string
    adminUserId: string
    memberUserIds: readonly string[]
  }) => ChatConversationRecord
  messageCount: () => number
  published: () => ChatPublishedEvent[]
} {
  const conversations = new Map<string, ChatConversationRecord>()
  const dmIndex = new Map<string, string>()
  const members = new Map<string, ChatMemberRecord>()
  const messages = new Map<string, ChatMessageRecord>()
  const seqIndex = new Map<string, string>()
  const clientIndex = new Map<string, string>()
  const events: ChatPublishedEvent[] = []
  let seq = 0
  const newId =
    opts?.newId ??
    ((prefix: string) => {
      seq += 1
      return `${prefix}_${seq}_${randomUUID().replace(/-/g, '').slice(0, 8)}`
    })
  const now = opts?.now ?? (() => new Date())

  const tx: ChatTx = {
    async findDm(low, high) {
      const id = dmIndex.get(pairKey(low, high))
      return id ? (conversations.get(id) ?? null) : null
    },
    async findConversation(id) {
      return conversations.get(id) ?? null
    },
    async lockConversation(id) {
      return conversations.get(id) ?? null
    },
    async insertConversation(row) {
      if (row.userLow && row.userHigh && dmIndex.has(pairKey(row.userLow, row.userHigh))) {
        return 'conflict'
      }
      conversations.set(row.id, { ...row })
      if (row.userLow && row.userHigh) dmIndex.set(pairKey(row.userLow, row.userHigh), row.id)
      return 'ok'
    },
    async insertMember(row) {
      members.set(memberKey(row.conversationId, row.userId), { ...row })
    },
    async findMember(conversationId, userId) {
      return members.get(memberKey(conversationId, userId)) ?? null
    },
    async listActiveMemberUserIds(conversationId) {
      const out: string[] = []
      for (const row of members.values()) {
        if (row.conversationId !== conversationId) continue
        if (!isActiveMember(row.leftAt)) continue
        out.push(row.userId)
      }
      return out
    },
    async findMessageByClientKey(conversationId, senderId, clientKey) {
      const id = clientIndex.get(clientKeyOf(conversationId, senderId, clientKey))
      return id ? (messages.get(id) ?? null) : null
    },
    async bumpLastSeq(conversationId, preview, at) {
      const current = conversations.get(conversationId)
      if (!current) throw new Error('chat conversation missing')
      const next = current.lastSeq + 1
      conversations.set(conversationId, {
        ...current,
        lastSeq: next,
        lastPreview: preview,
        lastMessageAt: at,
      })
      return next
    },
    async insertMessage(row) {
      const seqKey = `${row.conversationId}\0${row.seq}`
      const key = clientKeyOf(row.conversationId, row.senderId, row.clientKey)
      if (seqIndex.has(seqKey) || clientIndex.has(key)) return 'conflict'
      messages.set(row.id, { ...row })
      seqIndex.set(seqKey, row.id)
      clientIndex.set(key, row.id)
      return 'ok'
    },
    async listVisibleMessages(conversationId, firstVisibleSeq) {
      return [...messages.values()]
        .filter(
          (row) =>
            row.conversationId === conversationId && seqVisible(row.seq, firstVisibleSeq),
        )
        .sort((a, b) => a.seq - b.seq)
    },
    async listMembershipsForUser(userId) {
      return [...members.values()].filter((row) => row.userId === userId)
    },
    async listActiveMembers(conversationId) {
      return [...members.values()].filter(
        (row) =>
          row.conversationId === conversationId && isActiveMember(row.leftAt),
      )
    },
    async listTombstoneSeqs(conversationId, firstVisibleSeq) {
      return [...messages.values()]
        .filter(
          (row) =>
            row.conversationId === conversationId &&
            row.deletedAt != null &&
            seqVisible(row.seq, firstVisibleSeq),
        )
        .map((row) => row.seq)
    },
    async updateLastReadSeq(conversationId, userId, lastReadSeq) {
      const key = memberKey(conversationId, userId)
      const current = members.get(key)
      if (!current) return
      members.set(key, { ...current, lastReadSeq })
    },
  }

  const runtime: ChatRuntime = {
    newId,
    now,
    consume: opts?.consume,
    async withTx(fn) {
      return fn(tx)
    },
    async publish(channel, type, payload) {
      if (opts?.publishFails) throw new Error('publish failed')
      events.push({ channel, type, payload })
    },
  }

  return {
    openOrCreateDm: (input) => openOrCreateDmWith(runtime, input),
    sendMessage: (input) => sendMessageWith(runtime, input),
    listMessages: (input) => listMessagesWith(runtime, input),
    listInbox: (input) => listInboxWith(runtime, input),
    markRead: (input) => markReadWith(runtime, input),
    conversation: (id) => conversations.get(id) ?? null,
    member: (conversationId, userId) =>
      members.get(memberKey(conversationId, userId)) ?? null,
    setLastSeq: (conversationId, lastSeq) => {
      const current = conversations.get(conversationId)
      if (!current) return
      conversations.set(conversationId, { ...current, lastSeq })
    },
    setLastReadSeq: (conversationId, userId, lastReadSeq) => {
      const key = memberKey(conversationId, userId)
      const current = members.get(key)
      if (!current) return
      members.set(key, { ...current, lastReadSeq })
    },
    tombstone: (conversationId, seq) => {
      for (const [id, row] of messages) {
        if (row.conversationId !== conversationId || row.seq !== seq) continue
        messages.set(id, { ...row, body: '', deletedAt: now() })
      }
    },
    insertGroup: ({ title, adminUserId, memberUserIds }) => {
      const createdAt = now()
      const conversation: ChatConversationRecord = {
        id: newId('cht'),
        kind: 'group',
        userLow: null,
        userHigh: null,
        title,
        adminUserId,
        lastSeq: 0,
        lastPreview: '',
        lastMessageAt: null,
        closedAt: null,
        createdAt,
      }
      conversations.set(conversation.id, conversation)
      for (const userId of memberUserIds) {
        members.set(memberKey(conversation.id, userId), {
          id: newId('chm'),
          conversationId: conversation.id,
          userId,
          joinedAt: createdAt,
          leftAt: null,
          firstVisibleSeq: 1,
          lastReadSeq: 0,
        })
      }
      return conversation
    },
    leave: (conversationId, userId) => {
      const key = memberKey(conversationId, userId)
      const current = members.get(key)
      if (!current) return
      members.set(key, { ...current, leftAt: now() })
    },
    setFirstVisibleSeq: (conversationId, userId, firstVisibleSeq) => {
      const key = memberKey(conversationId, userId)
      const current = members.get(key)
      if (!current) return
      members.set(key, { ...current, firstVisibleSeq })
    },
    messageCount: () => messages.size,
    published: () => [...events],
  }
}
