/**
 * Postgres Chat store for direct messages.
 * Unique pair, UPDATE … RETURNING for last_seq, insert in that same transaction.
 * Publish after commit. A failed publish leaves the row.
 */

import 'server-only'

import { and, asc, eq, gte, isNotNull, isNull, sql } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'
import { getRealtimePort } from '@/core/realtime'
import { getRateLimiter } from '@/core/security/rate-limit'
import {
  sfChatConversations,
  sfChatMembers,
  sfChatMessages,
} from '@/modules/chat/schema'

import {
  listInboxWith,
  listMessagesWith,
  markReadWith,
  openOrCreateDmWith,
  sendMessageWith,
} from './engine'
import type {
  ChatConversationKind,
  ChatConversationRecord,
  ChatMemberRecord,
  ChatMessageRecord,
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

type ChatDb = typeof db
type ChatTxDb = Parameters<Parameters<ChatDb['transaction']>[0]>[0]

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '')}`
}

function asKind(value: string): ChatConversationKind {
  return value === 'group' ? 'group' : 'dm'
}

function mapConversation(
  row: typeof sfChatConversations.$inferSelect,
): ChatConversationRecord {
  return {
    id: row.id,
    kind: asKind(row.kind),
    userLow: row.userLow,
    userHigh: row.userHigh,
    title: row.title ?? '',
    adminUserId: row.adminUserId ?? '',
    lastSeq: row.lastSeq,
    lastPreview: row.lastPreview ?? '',
    lastMessageAt: row.lastMessageAt,
    closedAt: row.closedAt,
    createdAt: row.createdAt,
  }
}

function mapMember(row: typeof sfChatMembers.$inferSelect): ChatMemberRecord {
  return {
    id: row.id,
    conversationId: row.conversationId,
    userId: row.userId,
    joinedAt: row.joinedAt,
    leftAt: row.leftAt,
    firstVisibleSeq: row.firstVisibleSeq,
    lastReadSeq: row.lastReadSeq,
  }
}

function mapMessage(row: typeof sfChatMessages.$inferSelect): ChatMessageRecord {
  return {
    id: row.id,
    conversationId: row.conversationId,
    seq: row.seq,
    senderId: row.senderId,
    body: row.body,
    clientKey: row.clientKey,
    deletedAt: row.deletedAt,
    createdAt: row.createdAt,
  }
}

function isUniqueConflict(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error)
  return /unique|duplicate/i.test(msg)
}

function chatTx(tx: ChatTxDb): ChatTx {
  return {
    async findDm(low, high) {
      const [row] = await tx
        .select()
        .from(sfChatConversations)
        .where(
          and(
            eq(sfChatConversations.kind, 'dm'),
            eq(sfChatConversations.userLow, low),
            eq(sfChatConversations.userHigh, high),
          ),
        )
        .limit(1)
      return row ? mapConversation(row) : null
    },
    async findConversation(id) {
      const [row] = await tx
        .select()
        .from(sfChatConversations)
        .where(eq(sfChatConversations.id, id))
        .limit(1)
      return row ? mapConversation(row) : null
    },
    async lockConversation(id) {
      await tx.execute(
        sql`select id from sf_chat_conversations where id = ${id} for update`,
      )
      const [row] = await tx
        .select()
        .from(sfChatConversations)
        .where(eq(sfChatConversations.id, id))
        .limit(1)
      return row ? mapConversation(row) : null
    },
    async insertConversation(row) {
      const inserted = await tx
        .insert(sfChatConversations)
        .values({
          id: row.id,
          kind: row.kind,
          userLow: row.userLow,
          userHigh: row.userHigh,
          title: row.title,
          adminUserId: row.adminUserId,
          lastSeq: row.lastSeq,
          lastPreview: row.lastPreview,
          lastMessageAt: row.lastMessageAt,
          closedAt: row.closedAt,
          createdAt: row.createdAt,
        })
        .onConflictDoNothing({
          target: [sfChatConversations.userLow, sfChatConversations.userHigh],
        })
        .returning({ id: sfChatConversations.id })
      return inserted[0] ? 'ok' : 'conflict'
    },
    async insertMember(row) {
      await tx.insert(sfChatMembers).values({
        id: row.id,
        conversationId: row.conversationId,
        userId: row.userId,
        joinedAt: row.joinedAt,
        leftAt: row.leftAt,
        firstVisibleSeq: row.firstVisibleSeq,
        lastReadSeq: row.lastReadSeq,
      })
    },
    async findMember(conversationId, userId) {
      const [row] = await tx
        .select()
        .from(sfChatMembers)
        .where(
          and(
            eq(sfChatMembers.conversationId, conversationId),
            eq(sfChatMembers.userId, userId),
          ),
        )
        .limit(1)
      return row ? mapMember(row) : null
    },
    async listActiveMemberUserIds(conversationId) {
      const rows = await tx
        .select({ userId: sfChatMembers.userId })
        .from(sfChatMembers)
        .where(
          and(
            eq(sfChatMembers.conversationId, conversationId),
            isNull(sfChatMembers.leftAt),
          ),
        )
      return rows.map((row) => row.userId)
    },
    async findMessageByClientKey(conversationId, senderId, clientKey) {
      const [row] = await tx
        .select()
        .from(sfChatMessages)
        .where(
          and(
            eq(sfChatMessages.conversationId, conversationId),
            eq(sfChatMessages.senderId, senderId),
            eq(sfChatMessages.clientKey, clientKey),
          ),
        )
        .limit(1)
      return row ? mapMessage(row) : null
    },
    async bumpLastSeq(conversationId, preview, at) {
      const [row] = await tx
        .update(sfChatConversations)
        .set({
          lastSeq: sql`${sfChatConversations.lastSeq} + 1`,
          lastPreview: preview,
          lastMessageAt: at,
        })
        .where(eq(sfChatConversations.id, conversationId))
        .returning({ lastSeq: sfChatConversations.lastSeq })
      if (!row) throw new Error('chat conversation missing')
      return row.lastSeq
    },
    async insertMessage(row) {
      try {
        await tx.insert(sfChatMessages).values({
          id: row.id,
          conversationId: row.conversationId,
          seq: row.seq,
          senderId: row.senderId,
          body: row.body,
          clientKey: row.clientKey,
          deletedAt: row.deletedAt,
          createdAt: row.createdAt,
        })
        return 'ok'
      } catch (error) {
        if (isUniqueConflict(error)) return 'conflict'
        throw error
      }
    },
    async listVisibleMessages(conversationId, firstVisibleSeq) {
      const rows = await tx
        .select()
        .from(sfChatMessages)
        .where(
          and(
            eq(sfChatMessages.conversationId, conversationId),
            gte(sfChatMessages.seq, firstVisibleSeq),
          ),
        )
        .orderBy(asc(sfChatMessages.seq))
      return rows.map(mapMessage)
    },
    async listMembershipsForUser(userId) {
      const rows = await tx
        .select()
        .from(sfChatMembers)
        .where(eq(sfChatMembers.userId, userId))
      return rows.map(mapMember)
    },
    async listActiveMembers(conversationId) {
      const rows = await tx
        .select()
        .from(sfChatMembers)
        .where(
          and(
            eq(sfChatMembers.conversationId, conversationId),
            isNull(sfChatMembers.leftAt),
          ),
        )
      return rows.map(mapMember)
    },
    async listTombstoneSeqs(conversationId, firstVisibleSeq) {
      const rows = await tx
        .select({ seq: sfChatMessages.seq })
        .from(sfChatMessages)
        .where(
          and(
            eq(sfChatMessages.conversationId, conversationId),
            gte(sfChatMessages.seq, firstVisibleSeq),
            isNotNull(sfChatMessages.deletedAt),
          ),
        )
      return rows.map((row) => row.seq)
    },
    async updateLastReadSeq(conversationId, userId, lastReadSeq) {
      await tx
        .update(sfChatMembers)
        .set({ lastReadSeq })
        .where(
          and(
            eq(sfChatMembers.conversationId, conversationId),
            eq(sfChatMembers.userId, userId),
            isNull(sfChatMembers.leftAt),
          ),
        )
    },
  }
}

function chatRuntime(): ChatRuntime {
  return {
    newId,
    now: () => new Date(),
    async withTx(fn) {
      return db.transaction(async (tx) => fn(chatTx(tx)))
    },
    async publish(channel, type, payload) {
      await getRealtimePort().publish(channel, type, { ...payload })
    },
    async consume(key, options) {
      const result = await getRateLimiter().consume(key, options)
      return result.ok
    },
  }
}

export async function openOrCreateDm(
  input: OpenOrCreateDmInput,
): Promise<OpenOrCreateDmResult> {
  return openOrCreateDmWith(chatRuntime(), input)
}

export async function sendMessage(input: SendMessageInput): Promise<SendMessageResult> {
  return sendMessageWith(chatRuntime(), input)
}

export async function listMessages(
  input: ListMessagesInput,
): Promise<ListMessagesResult> {
  return listMessagesWith(chatRuntime(), input)
}

export async function listInbox(input: ListInboxInput): Promise<ListInboxResult> {
  return listInboxWith(chatRuntime(), input)
}

export async function markRead(input: MarkReadInput): Promise<MarkReadResult> {
  return markReadWith(chatRuntime(), input)
}
