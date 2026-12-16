/**
 * product:notifications tables. Social and Chat do not own these rows.
 */

import { boolean, index, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

export const sfNotifications = pgTable(
  'sf_notifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    kind: text('kind').notNull(),
    sourceModule: text('source_module').notNull(),
    sourceId: text('source_id').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('sf_notifications_user_idx').on(table.userId, table.createdAt),
    uniqueIndex('sf_notifications_source_uidx').on(
      table.userId,
      table.kind,
      table.sourceModule,
      table.sourceId,
    ),
  ],
)

export const sfNotificationPrefs = pgTable(
  'sf_notification_prefs',
  {
    userId: text('user_id').notNull(),
    kind: text('kind').notNull(),
    inApp: boolean('in_app').notNull().default(true),
    email: boolean('email').notNull().default(true),
  },
  (table) => [uniqueIndex('sf_notification_prefs_user_kind_uidx').on(table.userId, table.kind)],
)
