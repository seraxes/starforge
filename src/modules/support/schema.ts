/**
 * product:support tables (sf_support_*).
 * Included via drizzle.config schema glob under src/modules.
 *
 * S4: kinds, tickets, entries. Cross-pack ids are plain text — no FKs.
 */

import { sql } from 'drizzle-orm'
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

/**
 * Ticket kind catalog.
 * Statuses stay fixed (new / in_progress / waiting / done / rejected); a kind only relabels them.
 */
export const sfSupportKinds = pgTable(
  'sf_support_kinds',
  {
    id: text('id').primaryKey(),
    key: text('key').notNull(),
    label: text('label').notNull().default(''),
    enabled: boolean('enabled').notNull().default(true),
    formDefinitionId: text('form_definition_id').notNull().default(''),
    /** driver | staff | both */
    whoMayOpen: text('who_may_open').notNull().default('both'),
    dueHours: integer('due_hours').notNull().default(24),
    statusLabelNew: text('status_label_new').notNull().default('New'),
    statusLabelInProgress: text('status_label_in_progress').notNull().default('In progress'),
    statusLabelWaiting: text('status_label_waiting').notNull().default('Waiting'),
    statusLabelDone: text('status_label_done').notNull().default('Done'),
    statusLabelRejected: text('status_label_rejected').notNull().default('Rejected'),
    templateReceivedId: text('template_received_id').notNull().default(''),
    templateAnsweredId: text('template_answered_id').notNull().default(''),
    templateClosedId: text('template_closed_id').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('sf_support_kinds_key_uidx').on(table.key),
    index('sf_support_kinds_enabled_idx').on(table.enabled),
    index('sf_support_kinds_sort_idx').on(table.sortOrder),
  ],
)

/**
 * Open ticket. Answers stay in Forms (submission id only).
 * Subject is a plain-text snapshot — Support does not call Fleet.
 */
export const sfSupportTickets = pgTable(
  'sf_support_tickets',
  {
    id: text('id').primaryKey(),
    kindKey: text('kind_key').notNull(),
    requesterUserId: text('requester_user_id').notNull(),
    openedByUserId: text('opened_by_user_id').notNull(),
    /** vehicle | shift | empty */
    subjectKind: text('subject_kind').notNull().default(''),
    subjectId: text('subject_id').notNull().default(''),
    subjectLabel: text('subject_label').notNull().default(''),
    title: text('title').notNull().default(''),
    formSubmissionId: text('form_submission_id').notNull().default(''),
    /** new | in_progress | waiting | done | rejected */
    status: text('status').notNull().default('new'),
    assigneeUserId: text('assignee_user_id').notNull().default(''),
    /** normal | urgent */
    priority: text('priority').notNull().default('normal'),
    dueAt: timestamp('due_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolutionNote: text('resolution_note').notNull().default(''),
    /** Import identity. Empty on tickets opened in Starforge. */
    sourceKey: text('source_key').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('sf_support_tickets_requester_idx').on(table.requesterUserId),
    index('sf_support_tickets_kind_idx').on(table.kindKey),
    index('sf_support_tickets_status_idx').on(table.status),
    index('sf_support_tickets_created_idx').on(table.createdAt),
    uniqueIndex('sf_support_tickets_source_key_uidx')
      .on(table.sourceKey)
      .where(sql`${table.sourceKey} <> ''`),
  ],
)

/**
 * Thread entry: public reply, internal note, status change, or assignment.
 * Media ids are plain text references — no second upload stack.
 */
export const sfSupportEntries = pgTable(
  'sf_support_entries',
  {
    id: text('id').primaryKey(),
    ticketId: text('ticket_id').notNull(),
    authorUserId: text('author_user_id').notNull(),
    /** reply | note | status | assign */
    type: text('type').notNull(),
    body: text('body').notNull().default(''),
    mediaIds: jsonb('media_ids').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('sf_support_entries_ticket_idx').on(table.ticketId),
    index('sf_support_entries_created_idx').on(table.createdAt),
  ],
)
