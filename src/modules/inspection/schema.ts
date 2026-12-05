/**
 * product:inspection tables (sf_inspection_*).
 * Included via drizzle.config schema glob under src/modules.
 *
 * I2: templates and items.
 * I3: runs and item results.
 * Cross-pack ids are plain text — no FKs.
 */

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
 * Checklist template.
 * Subject kind is whatever string the site stores. Adding a kind does not
 * require a Fleet change.
 */
export const sfInspectionTemplates = pgTable(
  'sf_inspection_templates',
  {
    id: text('id').primaryKey(),
    key: text('key').notNull(),
    label: text('label').notNull().default(''),
    /** Free-text subject kind (site-declared). */
    subjectKind: text('subject_kind').notNull().default(''),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('sf_inspection_templates_key_uidx').on(table.key),
    index('sf_inspection_templates_enabled_idx').on(table.enabled),
    index('sf_inspection_templates_subject_kind_idx').on(table.subjectKind),
  ],
)

/**
 * Checklist item on one template.
 * template_id is plain text (no FK). Response: pass_fail | measure | text | photo.
 */
export const sfInspectionItems = pgTable(
  'sf_inspection_items',
  {
    id: text('id').primaryKey(),
    templateId: text('template_id').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    label: text('label').notNull().default(''),
    /** pass_fail | measure | text | photo */
    response: text('response').notNull().default('pass_fail'),
    required: boolean('required').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_inspection_items_template_idx').on(table.templateId),
    index('sf_inspection_items_template_order_idx').on(table.templateId, table.sortOrder),
  ],
)

/**
 * One pass of a template against a subject (I3).
 * Template key and subject label are snapshots taken at start.
 * result: incomplete | pass | fail. Open = incomplete.
 */
export const sfInspectionRuns = pgTable(
  'sf_inspection_runs',
  {
    id: text('id').primaryKey(),
    templateKey: text('template_key').notNull(),
    subjectKind: text('subject_kind').notNull().default(''),
    subjectId: text('subject_id').notNull().default(''),
    /** Label snapshot at start. Later template edits do not change this. */
    subjectLabel: text('subject_label').notNull().default(''),
    inspectorUserId: text('inspector_user_id').notNull().default(''),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    /** incomplete | pass | fail */
    result: text('result').notNull().default('incomplete'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_inspection_runs_template_key_idx').on(table.templateKey),
    index('sf_inspection_runs_subject_idx').on(
      table.templateKey,
      table.subjectKind,
      table.subjectId,
    ),
    index('sf_inspection_runs_result_idx').on(table.result),
    index('sf_inspection_runs_inspector_idx').on(table.inspectorUserId),
  ],
)

/**
 * Per-item answer on a run (I3).
 * media_ids are Media ids the caller already has. ticket_id is plain text;
 * Inspection never opens the ticket.
 */
export const sfInspectionResults = pgTable(
  'sf_inspection_results',
  {
    id: text('id').primaryKey(),
    runId: text('run_id').notNull(),
    itemId: text('item_id').notNull(),
    value: text('value').notNull().default(''),
    mediaIds: jsonb('media_ids').$type<string[]>().notNull().default([]),
    ticketId: text('ticket_id').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_inspection_results_run_idx').on(table.runId),
    index('sf_inspection_results_item_idx').on(table.itemId),
    uniqueIndex('sf_inspection_results_run_item_uidx').on(table.runId, table.itemId),
  ],
)
