/**
 * product:resources tables (sf_resources_*).
 * Included via drizzle.config schema glob under src/modules.
 *
 * R1–R3: types, individual items, depot key list, movement log + handover media.
 * Cross-pack ids are plain text — no FKs.
 * Do not create sf_resources_stock here (R4).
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
 * Resource type catalog.
 * Tracking is individual or counted. Size options are labels for counted only.
 */
export const sfResourcesTypes = pgTable(
  'sf_resources_types',
  {
    id: text('id').primaryKey(),
    key: text('key').notNull(),
    label: text('label').notNull().default(''),
    /** individual | counted */
    tracking: text('tracking').notNull().default('individual'),
    enabled: boolean('enabled').notNull().default(true),
    handoverDocumentRequired: boolean('handover_document_required').notNull().default(false),
    /** Label list. Empty for individual. */
    sizeOptions: jsonb('size_options').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('sf_resources_types_key_uidx').on(table.key),
    index('sf_resources_types_enabled_idx').on(table.enabled),
    index('sf_resources_types_tracking_idx').on(table.tracking),
  ],
)

/**
 * Individual item. Status in_stock / assigned / lost / retired.
 * Holder kind + id are plain text (user | vehicle | depot). Empty while in_stock.
 */
export const sfResourcesItems = pgTable(
  'sf_resources_items',
  {
    id: text('id').primaryKey(),
    typeId: text('type_id').notNull(),
    label: text('label').notNull().default(''),
    note: text('note').notNull().default(''),
    /** in_stock | assigned | lost | retired */
    status: text('status').notNull().default('in_stock'),
    /** user | vehicle | depot | empty */
    holderKind: text('holder_kind').notNull().default(''),
    holderId: text('holder_id').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_resources_items_type_idx').on(table.typeId),
    index('sf_resources_items_status_idx').on(table.status),
    index('sf_resources_items_holder_idx').on(table.holderKind, table.holderId),
  ],
)

/**
 * Depot key catalog while Fleet is off.
 * Fleet owns stations when that pack is on — do not copy Fleet station columns here.
 */
export const sfResourcesDepots = pgTable(
  'sf_resources_depots',
  {
    id: text('id').primaryKey(),
    key: text('key').notNull(),
    label: text('label').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [uniqueIndex('sf_resources_depots_key_uidx').on(table.key)],
)

/**
 * Append-only movement log (R2–R3).
 * Kind: issue | return | lost (receive / adjust later for counted).
 * No update and no delete. Issue may store Documents media id + link id.
 */
export const sfResourcesMovements = pgTable(
  'sf_resources_movements',
  {
    id: text('id').primaryKey(),
    itemId: text('item_id').notNull(),
    typeId: text('type_id').notNull(),
    /** issue | return | lost */
    kind: text('kind').notNull(),
    quantity: integer('quantity').notNull().default(1),
    /** user | vehicle | depot */
    holderKind: text('holder_kind').notNull().default(''),
    holderId: text('holder_id').notNull().default(''),
    actorUserId: text('actor_user_id').notNull().default(''),
    documentLinkId: text('document_link_id').notNull().default(''),
    /** Documents render media id on issue when handover succeeds. */
    mediaId: text('media_id').notNull().default(''),
    ticketId: text('ticket_id').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('sf_resources_movements_item_idx').on(table.itemId),
    index('sf_resources_movements_type_idx').on(table.typeId),
    index('sf_resources_movements_holder_idx').on(table.holderKind, table.holderId),
    index('sf_resources_movements_created_idx').on(table.createdAt),
  ],
)
