/**
 * product:chat tables. Slices 9–10 (video, calls) stay later.
 */

import { sql } from 'drizzle-orm'
import { index, integer, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

export const sfChatConversations = pgTable(
  'sf_chat_conversations',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    userLow: text('user_low'),
    userHigh: text('user_high'),
    title: text('title').notNull().default(''),
    adminUserId: text('admin_user_id').notNull().default(''),
    lastSeq: integer('last_seq').notNull().default(0),
    lastPreview: text('last_preview').notNull().default(''),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('sf_chat_dm_pair_uidx').on(table.userLow, table.userHigh)],
)

export const sfChatMembers = pgTable(
  'sf_chat_members',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id').notNull(),
    userId: text('user_id').notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
    leftAt: timestamp('left_at', { withTimezone: true }),
    firstVisibleSeq: integer('first_visible_seq').notNull().default(1),
    lastReadSeq: integer('last_read_seq').notNull().default(0),
  },
  (table) => [
    uniqueIndex('sf_chat_members_pair_uidx').on(table.conversationId, table.userId),
    index('sf_chat_members_user_idx').on(table.userId),
  ],
)

export const sfChatMessages = pgTable(
  'sf_chat_messages',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id').notNull(),
    seq: integer('seq').notNull(),
    senderId: text('sender_id').notNull().default(''),
    body: text('body').notNull().default(''),
    clientKey: text('client_key').notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('sf_chat_messages_seq_uidx').on(table.conversationId, table.seq),
    uniqueIndex('sf_chat_messages_client_uidx').on(
      table.conversationId,
      table.senderId,
      table.clientKey,
    ),
  ],
)

export const sfChatPrefs = pgTable('sf_chat_prefs', {
  userId: text('user_id').primaryKey(),
  dmPolicy: text('dm_policy').notNull().default('everyone'),
  chatDisabledAt: timestamp('chat_disabled_at', { withTimezone: true }),
})

export const sfChatReports = pgTable(
  'sf_chat_reports',
  {
    id: text('id').primaryKey(),
    reporterId: text('reporter_id').notNull(),
    messageId: text('message_id').notNull(),
    reason: text('reason').notNull().default(''),
    status: text('status').notNull().default('open'),
    snapshot: text('snapshot').notNull().default('[]'),
    /** Sender of the reported message. Kept after resolve clears the snapshot. */
    senderId: text('sender_id').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('sf_chat_reports_open_uidx')
      .on(table.reporterId, table.messageId)
      .where(sql`status = 'open'`),
  ],
)

export const sfChatAttachments = pgTable(
  'sf_chat_attachments',
  {
    id: text('id').primaryKey(),
    messageId: text('message_id').notNull(),
    mediaId: text('media_id').notNull(),
    mime: text('mime').notNull().default(''),
    byteSize: integer('byte_size').notNull().default(0),
    name: text('name').notNull().default(''),
  },
  (table) => [uniqueIndex('sf_chat_attachments_media_uidx').on(table.mediaId)],
)
