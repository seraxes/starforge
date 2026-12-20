/**
 * Postgres Chat store for direct messages.
 * Unique pair, UPDATE … RETURNING for last_seq, insert in that same transaction.
 * Publish after commit. A failed publish leaves the row.
 */

import 'server-only'

import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db, sfUsers } from '@/core/db'
import { loadModuleSettingsDocument } from '@/core/modules/module-settings-store'
import { getRealtimePort } from '@/core/realtime'
import { getRateLimiter } from '@/core/security/rate-limit'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import {
  sfChatAttachments,
  sfChatConversations,
  sfChatMembers,
  sfChatMessages,
  sfChatPrefs,
  sfChatReports,
} from '@/modules/chat/schema'

import {
  CHAT_CREATE_RATE_LIMIT,
  addGroupMemberWith,
  createGroupWith,
  getOwnChatPrefsWith,
  leaveGroupWith,
  listChatDisabledWith,
  listChatDraftLibraryWith,
  listChatReportsWith,
  listInboxWith,
  listMessagesWith,
  markReadWith,
  openOrCreateDmWith,
  removeGroupMemberWith,
  renameGroupWith,
  reportMessageWith,
  resolveChatReportWith,
  sendMessageWith,
  setChatDisabledWith,
  setDmPolicyWith,
  sweepChatDraftsWith,
  tombstoneMessageWith,
} from './engine'
import { CHAT_BOUND_CONTEXT, CHAT_DRAFT_CONTEXT, CHAT_GROUP_CAP_DEFAULT } from './rules'
import type {
  ChatAttachmentRecord,
  ChatConversationKind,
  ChatConversationRecord,
  ChatMemberRecord,
  ChatMessageRecord,
  ChatReportRecord,
  ChatRuntime,
  ChatTx,
  AddGroupMemberInput,
  AddGroupMemberResult,
  CreateGroupInput,
  CreateGroupResult,
  GetOwnChatPrefsResult,
  LeaveGroupInput,
  LeaveGroupResult,
  ListChatDisabledInput,
  ListChatDisabledResult,
  ListChatDraftLibraryResult,
  SetChatDisabledInput,
  SetChatDisabledResult,
  SetDmPolicyInput,
  SetDmPolicyResult,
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

function asReportStatus(value: string): ChatReportRecord['status'] {
  return value === 'resolved' ? 'resolved' : 'open'
}

function mapAttachment(
  row: typeof sfChatAttachments.$inferSelect,
): ChatAttachmentRecord {
  return {
    id: row.id,
    messageId: row.messageId,
    mediaId: row.mediaId,
    mime: row.mime ?? '',
    byteSize: row.byteSize,
    name: row.name ?? '',
  }
}

function mapReport(row: typeof sfChatReports.$inferSelect): ChatReportRecord {
  return {
    id: row.id,
    reporterId: row.reporterId,
    messageId: row.messageId,
    reason: row.reason ?? '',
    status: asReportStatus(row.status),
    snapshot: row.snapshot ?? '[]',
    senderId: row.senderId ?? '',
    createdAt: row.createdAt,
    resolvedAt: row.resolvedAt,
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
      const values = {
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
      }
      if (row.kind === 'group') {
        await tx.insert(sfChatConversations).values(values)
        return 'ok'
      }
      const inserted = await tx
        .insert(sfChatConversations)
        .values(values)
        .onConflictDoNothing({
          target: [sfChatConversations.userLow, sfChatConversations.userHigh],
        })
        .returning({ id: sfChatConversations.id })
      return inserted[0] ? 'ok' : 'conflict'
    },
    async updateConversation(row) {
      await tx
        .update(sfChatConversations)
        .set({
          title: row.title,
          adminUserId: row.adminUserId,
          lastSeq: row.lastSeq,
          lastPreview: row.lastPreview,
          lastMessageAt: row.lastMessageAt,
          closedAt: row.closedAt,
        })
        .where(eq(sfChatConversations.id, row.id))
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
    async updateMember(row) {
      await tx
        .update(sfChatMembers)
        .set({
          joinedAt: row.joinedAt,
          leftAt: row.leftAt,
          firstVisibleSeq: row.firstVisibleSeq,
          lastReadSeq: row.lastReadSeq,
        })
        .where(eq(sfChatMembers.id, row.id))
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
    async listVisibleMessages(conversationId, firstVisibleSeq, page) {
      const where = and(
        eq(sfChatMessages.conversationId, conversationId),
        gte(sfChatMessages.seq, firstVisibleSeq),
        page?.beforeSeq != null ? lt(sfChatMessages.seq, page.beforeSeq) : undefined,
      )
      if (!page) {
        const rows = await tx
          .select()
          .from(sfChatMessages)
          .where(where)
          .orderBy(asc(sfChatMessages.seq))
        return rows.map(mapMessage)
      }
      const rows = await tx
        .select()
        .from(sfChatMessages)
        .where(where)
        .orderBy(desc(sfChatMessages.seq))
        .limit(page.limit)
      return rows.reverse().map(mapMessage)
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
    async findMessage(id) {
      const [row] = await tx
        .select()
        .from(sfChatMessages)
        .where(eq(sfChatMessages.id, id))
        .limit(1)
      return row ? mapMessage(row) : null
    },
    async listConversationMessages(conversationId) {
      const rows = await tx
        .select()
        .from(sfChatMessages)
        .where(eq(sfChatMessages.conversationId, conversationId))
        .orderBy(asc(sfChatMessages.seq))
      return rows.map(mapMessage)
    },
    async tombstoneMessage(id, deletedAt) {
      const [row] = await tx
        .update(sfChatMessages)
        .set({ body: '', deletedAt })
        .where(eq(sfChatMessages.id, id))
        .returning()
      return row ? mapMessage(row) : null
    },
    async updateLastPreview(conversationId, preview) {
      await tx
        .update(sfChatConversations)
        .set({ lastPreview: preview })
        .where(eq(sfChatConversations.id, conversationId))
    },
    async insertReport(row) {
      const inserted = await tx
        .insert(sfChatReports)
        .values({
          id: row.id,
          reporterId: row.reporterId,
          messageId: row.messageId,
          reason: row.reason,
          status: row.status,
          snapshot: row.snapshot,
          senderId: row.senderId,
          createdAt: row.createdAt,
          resolvedAt: row.resolvedAt,
        })
        .onConflictDoNothing()
        .returning({ id: sfChatReports.id })
      return inserted[0] ? 'ok' : 'conflict'
    },
    async hasOpenReportBy(reporterId, messageId) {
      const [row] = await tx
        .select({ id: sfChatReports.id })
        .from(sfChatReports)
        .where(
          and(
            eq(sfChatReports.reporterId, reporterId),
            eq(sfChatReports.messageId, messageId),
            eq(sfChatReports.status, 'open'),
          ),
        )
        .limit(1)
      return Boolean(row)
    },
    async findReport(id) {
      const [row] = await tx
        .select()
        .from(sfChatReports)
        .where(eq(sfChatReports.id, id))
        .limit(1)
      return row ? mapReport(row) : null
    },
    async listReports(limit) {
      const rows = await tx
        .select()
        .from(sfChatReports)
        .orderBy(desc(sfChatReports.createdAt))
        .limit(limit ?? 100)
      return rows.map(mapReport)
    },
    async hasReportForSender(userId) {
      const [row] = await tx
        .select({ id: sfChatReports.id })
        .from(sfChatReports)
        .where(eq(sfChatReports.senderId, userId))
        .limit(1)
      return Boolean(row)
    },
    async hasOpenReportForMessage(messageId) {
      const [row] = await tx
        .select({ id: sfChatReports.id })
        .from(sfChatReports)
        .where(
          and(
            eq(sfChatReports.messageId, messageId),
            eq(sfChatReports.status, 'open'),
          ),
        )
        .limit(1)
      return Boolean(row)
    },
    async updateReport(row) {
      await tx
        .update(sfChatReports)
        .set({
          status: row.status,
          snapshot: row.snapshot,
          resolvedAt: row.resolvedAt,
        })
        .where(eq(sfChatReports.id, row.id))
    },
    async findPrefs(userId) {
      const [row] = await tx
        .select()
        .from(sfChatPrefs)
        .where(eq(sfChatPrefs.userId, userId))
        .limit(1)
      if (!row) return null
      return {
        userId: row.userId,
        dmPolicy: row.dmPolicy,
        chatDisabledAt: row.chatDisabledAt,
      }
    },
    async upsertPrefs(row) {
      await tx
        .insert(sfChatPrefs)
        .values({
          userId: row.userId,
          dmPolicy: row.dmPolicy,
          chatDisabledAt: row.chatDisabledAt,
        })
        .onConflictDoUpdate({
          target: sfChatPrefs.userId,
          set: { dmPolicy: row.dmPolicy, chatDisabledAt: row.chatDisabledAt },
        })
    },
    async listDisabledUserIds(userIds) {
      if (userIds.length === 0) return []
      const rows = await tx
        .select({ userId: sfChatPrefs.userId })
        .from(sfChatPrefs)
        .where(
          and(inArray(sfChatPrefs.userId, [...userIds]), isNotNull(sfChatPrefs.chatDisabledAt)),
        )
      return rows.map((row) => row.userId)
    },
    async lockMediaBind(mediaId) {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`sf_chat_media:${mediaId}`}, 0))`,
      )
    },
    async insertAttachment(row) {
      try {
        await tx.insert(sfChatAttachments).values({
          id: row.id,
          messageId: row.messageId,
          mediaId: row.mediaId,
          mime: row.mime,
          byteSize: row.byteSize,
          name: row.name,
        })
        return 'ok'
      } catch (error) {
        if (isUniqueConflict(error)) return 'conflict'
        throw error
      }
    },
    async listAttachmentsForMessages(messageIds) {
      if (messageIds.length === 0) return []
      const rows = await tx
        .select()
        .from(sfChatAttachments)
        .where(inArray(sfChatAttachments.messageId, [...messageIds]))
      return rows.map(mapAttachment)
    },
    async findAttachmentByMediaId(mediaId) {
      const [row] = await tx
        .select()
        .from(sfChatAttachments)
        .where(eq(sfChatAttachments.mediaId, mediaId))
        .limit(1)
      return row ? mapAttachment(row) : null
    },
    async listBoundMediaIds(mediaIds) {
      if (mediaIds.length === 0) return []
      const rows = await tx
        .select({ mediaId: sfChatAttachments.mediaId })
        .from(sfChatAttachments)
        .where(inArray(sfChatAttachments.mediaId, [...mediaIds]))
      return rows.map((row) => row.mediaId)
    },
  }
}

async function isMediaEnabled(): Promise<boolean> {
  try {
    const settings = await getSiteSettings()
    return isCatalogModuleEnabled(settings, MODULE_IDS.media)
  } catch {
    return false
  }
}

async function findChatDraftMedia(userId: string, mediaId: string) {
  if (!(await isMediaEnabled())) return null
  const media = await import('@/modules/media/api.server')
  const owner = await media.findMemberMediaOwner(userId, mediaId)
  if (!owner || owner.context !== CHAT_DRAFT_CONTEXT) return null
  const doc = await media.findMediaById(mediaId)
  if (!doc) return null
  return {
    mime: (doc.mimeType || '').trim(),
    byteSize: typeof doc.filesize === 'number' ? doc.filesize : 0,
    name: (doc.filename || '').trim(),
  }
}

async function isSocialEnabled(): Promise<boolean> {
  try {
    const settings = await getSiteSettings()
    return isCatalogModuleEnabled(settings, MODULE_IDS.social)
  } catch {
    return false
  }
}

async function socialAreBlocked(userIdA: string, userIdB: string): Promise<boolean> {
  const social = await import('@/modules/social/api.server')
  return social.areBlocked(userIdA, userIdB)
}

async function socialFindFollow(
  followerUserId: string,
  followeeUserId: string,
): Promise<boolean> {
  const social = await import('@/modules/social/api.server')
  return Boolean(await social.findFollow(followerUserId, followeeUserId))
}

async function loadCreateDailyCap(): Promise<number> {
  try {
    const loaded = await loadModuleSettingsDocument(MODULE_IDS.chat, () => ({
      newConversationDailyCap: CHAT_CREATE_RATE_LIMIT,
      groupCap: CHAT_GROUP_CAP_DEFAULT,
    }))
    const raw = loaded.document.newConversationDailyCap
    const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim())
    if (!Number.isFinite(n) || n < 1) return CHAT_CREATE_RATE_LIMIT
    return Math.min(10_000, Math.trunc(n))
  } catch {
    return CHAT_CREATE_RATE_LIMIT
  }
}

async function loadGroupCap(): Promise<number> {
  try {
    const loaded = await loadModuleSettingsDocument(MODULE_IDS.chat, () => ({
      newConversationDailyCap: CHAT_CREATE_RATE_LIMIT,
      groupCap: CHAT_GROUP_CAP_DEFAULT,
    }))
    const raw = loaded.document.groupCap
    const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim())
    if (!Number.isFinite(n) || n < 1) return CHAT_GROUP_CAP_DEFAULT
    return Math.min(10_000, Math.trunc(n))
  } catch {
    return CHAT_GROUP_CAP_DEFAULT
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
    isSocialEnabled,
    async areBlocked(userIdA, userIdB) {
      if (!(await isSocialEnabled())) return false
      return socialAreBlocked(userIdA, userIdB)
    },
    async findFollow(followerUserId, followeeUserId) {
      if (!(await isSocialEnabled())) return false
      return socialFindFollow(followerUserId, followeeUserId)
    },
    createDailyCap: loadCreateDailyCap,
    groupCap: loadGroupCap,
    isMediaEnabled,
    findChatDraftMedia,
    listOwnMediaContexts,
    async userExists(userId) {
      const id = userId.trim()
      if (!id) return false
      const [row] = await db
        .select({ id: sfUsers.id })
        .from(sfUsers)
        .where(eq(sfUsers.id, id))
        .limit(1)
      return Boolean(row)
    },
    async markChatMediaBound(mediaId) {
      if (!(await isMediaEnabled())) return
      const media = await import('@/modules/media/api.server')
      await media.setMemberMediaContext(mediaId, CHAT_BOUND_CONTEXT)
    },
    async removeMedia(mediaId) {
      if (!(await isMediaEnabled())) return
      const media = await import('@/modules/media/api.server')
      await media.removeMediaAsset(mediaId)
    },
  }
}

async function listOwnMediaContexts(
  userId: string,
): Promise<{ mediaId: string; context: string }[]> {
  if (!(await isMediaEnabled())) return []
  const media = await import('@/modules/media/api.server')
  const rows = await media.listMemberMediaOwnersForUser(userId, CHAT_DRAFT_CONTEXT)
  return rows.map((row) => ({ mediaId: row.mediaId, context: row.context }))
}

export async function getOwnChatPrefs(input: {
  actorUserId: string
}): Promise<GetOwnChatPrefsResult> {
  return getOwnChatPrefsWith(chatRuntime(), input)
}

export async function setDmPolicy(input: SetDmPolicyInput): Promise<SetDmPolicyResult> {
  return setDmPolicyWith(chatRuntime(), input)
}

export async function setChatDisabled(
  input: SetChatDisabledInput,
): Promise<SetChatDisabledResult> {
  return setChatDisabledWith(chatRuntime(), input)
}

export async function listChatDisabled(
  input: ListChatDisabledInput,
): Promise<ListChatDisabledResult> {
  return listChatDisabledWith(chatRuntime(), input)
}

export async function listChatDraftLibrary(input: {
  actorUserId: string
}): Promise<ListChatDraftLibraryResult> {
  return listChatDraftLibraryWith(chatRuntime(), input)
}

export async function sweepChatDrafts(input: {
  drafts: readonly { mediaId: string; createdAt: Date }[]
  now: Date
  removeMedia: (mediaId: string) => Promise<void>
}): Promise<{ deleted: number }> {
  return sweepChatDraftsWith(chatRuntime(), input)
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

export async function reportMessage(
  input: ReportMessageInput,
): Promise<ReportMessageResult> {
  return reportMessageWith(chatRuntime(), input)
}

export async function tombstoneMessage(
  input: TombstoneMessageInput,
): Promise<TombstoneMessageResult> {
  return tombstoneMessageWith(chatRuntime(), input)
}

export async function listChatReports(
  input: ListChatReportsInput,
): Promise<ListChatReportsResult> {
  return listChatReportsWith(chatRuntime(), input)
}

export async function resolveChatReport(
  input: ResolveChatReportInput,
): Promise<ResolveChatReportResult> {
  return resolveChatReportWith(chatRuntime(), input)
}

export async function createGroup(input: CreateGroupInput): Promise<CreateGroupResult> {
  return createGroupWith(chatRuntime(), input)
}

export async function renameGroup(input: RenameGroupInput): Promise<RenameGroupResult> {
  return renameGroupWith(chatRuntime(), input)
}

export async function addGroupMember(
  input: AddGroupMemberInput,
): Promise<AddGroupMemberResult> {
  return addGroupMemberWith(chatRuntime(), input)
}

export async function removeGroupMember(
  input: RemoveGroupMemberInput,
): Promise<RemoveGroupMemberResult> {
  return removeGroupMemberWith(chatRuntime(), input)
}

export async function leaveGroup(input: LeaveGroupInput): Promise<LeaveGroupResult> {
  return leaveGroupWith(chatRuntime(), input)
}

export async function listBoundChatMediaIds(
  mediaIds: readonly string[],
): Promise<string[]> {
  return db.transaction(async (tx) => chatTx(tx).listBoundMediaIds(mediaIds))
}
