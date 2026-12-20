/**
 * product:chat account doors — DB path for export / hide / purge.
 *
 * Exposed on `@/modules/chat/api.server` for `loadModuleDoor('chat-api-server')`.
 * Hide keeps rows. Purge runs only when Core retention asks.
 */

import 'server-only'

import { and, eq, inArray, isNull } from 'drizzle-orm'

import { db } from '@/core/db'
import {
  sfChatAttachments,
  sfChatConversations,
  sfChatMembers,
  sfChatMessages,
  sfChatPrefs,
  sfChatReports,
} from '@/modules/chat/schema'

import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  ChatAccountTableName,
} from './account'
import { CHAT_ACCOUNT_TABLE_NAMES } from './account'
import {
  CHAT_DRAFT_CONTEXT,
  parseChatReportSnapshot,
  purgeGroupOutcome,
  snapshotIncludesUser,
} from './rules'

function emptyTables(): Record<ChatAccountTableName, unknown[]> {
  const tables = {} as Record<ChatAccountTableName, unknown[]>
  for (const name of CHAT_ACCOUNT_TABLE_NAMES) {
    tables[name] = []
  }
  return tables
}

/**
 * Export this member’s Chat rows for account download.
 * Null when userId is empty.
 */
export async function exportOwnChatRecordFromDb(
  userId: string,
  opts?: { now?: Date },
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = emptyTables()

  const memberships = await db
    .select()
    .from(sfChatMembers)
    .where(eq(sfChatMembers.userId, id))
  tables.sf_chat_members = memberships

  const conversationIds = [...new Set(memberships.map((row) => row.conversationId))]
  tables.sf_chat_conversations =
    conversationIds.length === 0
      ? []
      : await db
          .select()
          .from(sfChatConversations)
          .where(inArray(sfChatConversations.id, conversationIds))

  const sent = await db
    .select()
    .from(sfChatMessages)
    .where(eq(sfChatMessages.senderId, id))
  tables.sf_chat_messages = sent

  tables.sf_chat_prefs = await db
    .select()
    .from(sfChatPrefs)
    .where(eq(sfChatPrefs.userId, id))

  const reports = await db.select().from(sfChatReports)
  tables.sf_chat_reports = reports.filter((row) => {
    if (row.reporterId === id) return true
    return snapshotIncludesUser(parseChatReportSnapshot(row.snapshot), id)
  })

  const sentIds = sent.map((row) => row.id)
  tables.sf_chat_attachments =
    sentIds.length === 0
      ? []
      : await db
          .select()
          .from(sfChatAttachments)
          .where(inArray(sfChatAttachments.messageId, sentIds))

  return { exportedAt: now.toISOString(), userId: id, tables }
}

/**
 * Member / Core hide door. Keeps every Chat row.
 * Never calls purge. Staff accounts are refused.
 */
export async function hideOwnedChatContentInDb(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }
  return { ok: true, purged: false }
}

async function listOwnChatDraftMediaIds(userId: string): Promise<string[]> {
  const media = await import('@/modules/media/api.server')
  const rows = await media.listMemberMediaOwnersForUser(userId, CHAT_DRAFT_CONTEXT)
  return rows.map((row) => row.mediaId)
}

async function removeChatMedia(mediaIds: readonly string[]): Promise<void> {
  if (mediaIds.length === 0) return
  const media = await import('@/modules/media/api.server')
  for (const mediaId of mediaIds) {
    try {
      await media.removeMediaAsset(mediaId)
    } catch (error) {
      console.error('[chat] purge media delete failed', error)
    }
  }
}

/**
 * Core retention final-delete door.
 * Removes memberships, drops this user’s attachment rows, clears sender id on
 * messages that remain, and deletes report snapshots that include this user.
 * A group they ran promotes the earliest remaining `joinedAt`, or closes when
 * nobody remains. After commit, the files they uploaded for Chat are removed
 * through the Media door. Other members’ files stay.
 */
export async function purgeOwnChatRecordFromDb(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  let draftIds: string[] = []
  try {
    draftIds = await listOwnChatDraftMediaIds(userId)
  } catch (error) {
    console.error('[chat] purge draft list failed', error)
  }

  const mediaIds = await db.transaction(async (tx) => {
    const sent = await tx
      .select({ id: sfChatMessages.id })
      .from(sfChatMessages)
      .where(eq(sfChatMessages.senderId, userId))
    const sentIds = sent.map((row) => row.id)
    const sentMedia =
      sentIds.length === 0
        ? []
        : await tx
            .select({ mediaId: sfChatAttachments.mediaId })
            .from(sfChatAttachments)
            .where(inArray(sfChatAttachments.messageId, sentIds))
    if (sentIds.length > 0) {
      await tx
        .delete(sfChatAttachments)
        .where(inArray(sfChatAttachments.messageId, sentIds))
    }

    const memberships = await tx
      .select({ conversationId: sfChatMembers.conversationId })
      .from(sfChatMembers)
      .where(and(eq(sfChatMembers.userId, userId), isNull(sfChatMembers.leftAt)))
    const adminOf = await tx
      .select({ id: sfChatConversations.id })
      .from(sfChatConversations)
      .where(
        and(
          eq(sfChatConversations.kind, 'group'),
          eq(sfChatConversations.adminUserId, userId),
          isNull(sfChatConversations.closedAt),
        ),
      )
    const groupIds = [
      ...new Set([
        ...memberships.map((row) => row.conversationId),
        ...adminOf.map((row) => row.id),
      ]),
    ]
    if (groupIds.length > 0) {
      const groups = await tx
        .select()
        .from(sfChatConversations)
        .where(
          and(
            inArray(sfChatConversations.id, groupIds),
            eq(sfChatConversations.kind, 'group'),
            isNull(sfChatConversations.closedAt),
          ),
        )
        .for('update')
      for (const group of groups) {
        const remaining = await tx
          .select({ userId: sfChatMembers.userId, joinedAt: sfChatMembers.joinedAt })
          .from(sfChatMembers)
          .where(
            and(eq(sfChatMembers.conversationId, group.id), isNull(sfChatMembers.leftAt)),
          )
        const outcome = purgeGroupOutcome({
          adminUserId: group.adminUserId ?? '',
          purgedUserId: userId,
          remaining,
        })
        await tx
          .update(sfChatConversations)
          .set({
            adminUserId: outcome.adminUserId,
            ...(outcome.closed ? { closedAt: new Date() } : {}),
          })
          .where(eq(sfChatConversations.id, group.id))
      }
    }

    await tx.delete(sfChatMembers).where(eq(sfChatMembers.userId, userId))

    await tx
      .update(sfChatMessages)
      .set({ senderId: '' })
      .where(eq(sfChatMessages.senderId, userId))

    const reports = await tx.select().from(sfChatReports)
    const dropIds = reports
      .filter((row) => {
        if (row.reporterId === userId) return true
        return snapshotIncludesUser(parseChatReportSnapshot(row.snapshot), userId)
      })
      .map((row) => row.id)
    if (dropIds.length > 0) {
      await tx.delete(sfChatReports).where(inArray(sfChatReports.id, dropIds))
    }

    await tx.delete(sfChatPrefs).where(eq(sfChatPrefs.userId, userId))
    return [...new Set([...sentMedia.map((row) => row.mediaId), ...draftIds])]
  })

  await removeChatMedia(mediaIds)
  return { ok: true, purged: true }
}
