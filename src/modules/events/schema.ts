/**
 * product:events tables (sf_venues / sf_events / registrations / ticket tiers).
 * Included via drizzle.config schema glob under src/modules.
 */

import {
  boolean as pgBoolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

import type { TierPriceRules } from '@seraxes/module-events/price-rules'
import type { EventSeriesPattern } from '@seraxes/module-events/series'

/** Stored default. `time` is a list of bands; `sold` stays one rule. */
const EVENT_PRICE_RULES_DEFAULT: TierPriceRules = { time: [], sold: null }

/** Venue place entity — name, address, description, geo, cover/gallery, ACL. */
export const sfVenues = pgTable(
  'sf_venues',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull().default('Untitled venue'),
    /**
     * Place kind: `venue` (site rows), `field`, or `avenue`.
     * Existing rows stay `venue`.
     */
    kind: text('kind').notNull().default('venue'),
    /**
     * Member who owns this field or avenue. Empty = site venue.
     * Organizer create sets the signed-in organizer.
     */
    ownerUserId: text('owner_user_id').notNull().default(''),
    /** Free-form address / place text (Maps geo binder). */
    address: text('address').notNull().default(''),
    /** HTML description (Rich Editor). */
    description: text('description').notNull().default(''),
    /** WGS84 latitude (nullable until geocoded / set). */
    latitude: doublePrecision('latitude'),
    /** WGS84 longitude (nullable until geocoded / set). */
    longitude: doublePrecision('longitude'),
    /** Shared Media Manager id — cover image. */
    coverMediaId: text('cover_media_id'),
    /** Extra Media library ids (gallery). */
    galleryMediaIds: jsonb('gallery_media_ids').$type<string[]>().notNull().default([]),
    /**
     * Viewing ACL tags: `public` | `registered` | `group:<id>`.
     * Empty / omit = public (OR match).
     */
    accessTags: jsonb('access_tags').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_venues_name_idx').on(table.name),
    index('sf_venues_kind_idx').on(table.kind),
    index('sf_venues_owner_user_id_idx').on(table.ownerUserId),
  ],
)

/**
 * Editorial event category — label, viewing ACL, and the registration form
 * events in the category use unless an event picks another.
 * Not a featured flag, and not a milsim / association field.
 */
export const sfEventCategories = pgTable(
  'sf_event_categories',
  {
    id: text('id').primaryKey(),
    /** Default-locale title. Other locales live in content-locale files. */
    title: text('title').notNull().default('Untitled category'),
    /** Public hub filter key (`?category=`). */
    slug: text('slug'),
    /** Default-locale description. Other locales live in content-locale files. */
    description: text('description').notNull().default(''),
    /**
     * Forms definition used by events in this category.
     * Empty = shared `event-registration` form.
     */
    registrationFormId: text('registration_form_id').notNull().default(''),
    /** Optional parent category id. Empty/null = top level. */
    parentId: text('parent_id'),
    published: pgBoolean('published').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    /**
     * Viewing ACL tags: `public` | `registered` | `group:<id>`.
     * Empty = public. Events in the category also require this gate.
     */
    accessTags: jsonb('access_tags').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_event_categories_slug_idx').on(table.slug),
    index('sf_event_categories_sort_idx').on(table.sortOrder),
    index('sf_event_categories_parent_idx').on(table.parentId),
  ],
)

/** Event entity — schedule, venue ref, status, Media cover, capacity, ACL. */
export const sfEvents = pgTable(
  'sf_events',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull().default('Untitled event'),
    /** Optional public slug (particles / routes). */
    slug: text('slug'),
    /** draft | published | cancelled */
    status: text('status').notNull().default('draft'),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    /** IANA timezone id (e.g. Europe/Budapest). */
    timezone: text('timezone').notNull().default('UTC'),
    /**
     * ISO 4217 checkout currency for this event.
     * Empty = Payments site currency.
     */
    currency: text('currency').notNull().default(''),
    /**
     * Event base price in major units (individual price).
     * A ticket type with its own price replaces this. Null = no event base.
     */
    price: integer('price'),
    /**
     * Event-level automatic adjustments. `{ time: bands[], sold }`.
     * Several time-left bands; one sold-count rule.
     * Percent is of the price in effect (event base, or the ticket type price).
     */
    priceRules: jsonb('price_rules')
      .$type<TierPriceRules>()
      .notNull()
      .default(EVENT_PRICE_RULES_DEFAULT),
    venueId: text('venue_id').references(() => sfVenues.id, {
      onDelete: 'set null',
    }),
    /** Sanitized HTML description (product:rich-editor / TipTap). */
    description: text('description').notNull().default(''),
    coverMediaId: text('cover_media_id'),
    /**
     * Cover slider set (max 10). First id mirrors coverMediaId for cards/lists.
     * random/rotate display is Premium — persist now; public playback later.
     */
    coverMediaIds: jsonb('cover_media_ids').$type<string[]>().notNull().default([]),
    /** static | random | rotate — see EventCoverDisplayMode. */
    coverDisplayMode: text('cover_display_mode').notNull().default('static'),
    /** Gallery media ids from the shared Media library. */
    galleryMediaIds: jsonb('gallery_media_ids').$type<string[]>().notNull().default([]),
    /** Null = unlimited. */
    capacity: integer('capacity'),
    /** When full, public signup may join the waitlist (FIFO promote when seats free). */
    waitlistEnabled: pgBoolean('waitlist_enabled').notNull().default(true),
    /**
     * When true, a seat that would be registered stays `pending` until an admin
     * sets it registered. Paid holds stay `pending_payment` until paid first.
     */
    requireApproval: pgBoolean('require_approval').notNull().default(false),
    /** Null = open when published. */
    registrationOpensAt: timestamp('registration_opens_at', { withTimezone: true }),
    /** Null = no hard close (beyond event status). */
    registrationClosesAt: timestamp('registration_closes_at', { withTimezone: true }),
    /**
     * When true, signed-in attendees may cancel their own seat (no refund required).
     * Optional hard close via cancellationClosesAt.
     */
    selfCancelEnabled: pgBoolean('self_cancel_enabled').notNull().default(false),
    /**
     * When true, attendees may Switch-to another open ticket type in one step.
     * A linked payment stays on the seat. A higher quoted price is refused.
     * Optional hard close via cancellationClosesAt.
     */
    switchEnabled: pgBoolean('switch_enabled').notNull().default(false),
    /**
     * Optional hard close for self-cancel and/or Switch-to when those flags are on.
     * Null = no hard close while the matching flag is enabled.
     */
    cancellationClosesAt: timestamp('cancellation_closes_at', { withTimezone: true }),
    /**
     * When true, the public cancel form may offer a confirmed refund request
     * via product:payments (refunds themselves are not auto). Cancel still works
     * without this flag.
     */
    selfCancelRefund: pgBoolean('self_cancel_refund').notNull().default(false),
    /**
     * Premium merchant user who collects ticket money (own Barion / invoice keys).
     * Null = site MoR checkout via product:payments settings.
     */
    merchantUserId: text('merchant_user_id'),
    /**
     * Member who owns this event. Empty = staff-owned.
     * Distinct from public organizer parties.
     */
    organizerUserId: text('organizer_user_id').notNull().default(''),
    /** User ids who can manage this event (beyond app-admin). Kept for staff and backfill. */
    managerUserIds: jsonb('manager_user_ids').$type<string[]>().notNull().default([]),
    /** User ids who can help edit (same write surface as managers for now). */
    helperUserIds: jsonb('helper_user_ids').$type<string[]>().notNull().default([]),
    /** Group ids granted manager rights. */
    managerGroupIds: jsonb('manager_group_ids').$type<string[]>().notNull().default([]),
    /** Group ids granted helper rights. */
    helperGroupIds: jsonb('helper_group_ids').$type<string[]>().notNull().default([]),
    /** Party ids shown as organizers (order preserved). */
    organizerPartyIds: jsonb('organizer_party_ids').$type<string[]>().notNull().default([]),
    /** Party ids shown as speakers. */
    speakerPartyIds: jsonb('speaker_party_ids').$type<string[]>().notNull().default([]),
    /** Party ids shown as sponsors. */
    sponsorPartyIds: jsonb('sponsor_party_ids').$type<string[]>().notNull().default([]),
    /** Related event ids (manual see-also). Series copies use seriesId. */
    relatedEventIds: jsonb('related_event_ids').$type<string[]>().notNull().default([]),
    /**
     * Shared id for recurring copies created together.
     * Usually the first occurrence’s id. Null = standalone event.
     */
    seriesId: text('series_id'),
    /**
     * Create-time recurrence pattern (stored on the series root only).
     * Not evaluated live — copies are concrete sf_events rows.
     */
    seriesPattern: jsonb('series_pattern').$type<EventSeriesPattern | null>(),
    /** Short note above the public registration form. */
    signupNote: text('signup_note').notNull().default(''),
    /** Terms / conditions page URL (CMS or external). */
    termsUrl: text('terms_url').notNull().default(''),
    /**
     * When false, published event is omitted from public lists/particles
     * (direct URL still works subject to ACL + optional password).
     */
    listed: pgBoolean('listed').notNull().default(true),
    /**
     * When true, event is eligible for the Featured / carousel particle
     * (layout-placed; not baked into the Events hub views).
     */
    featured: pgBoolean('featured').notNull().default(false),
    /** Editorial category. Null = uncategorized. Featured stays a separate flag. */
    categoryId: text('category_id').references(() => sfEventCategories.id, {
      onDelete: 'set null',
    }),
    /**
     * Forms definition override for this event.
     * Empty = category form, then the shared event-registration form.
     */
    registrationFormId: text('registration_form_id').notNull().default(''),
    /** scrypt hash for optional shared access password; never expose to client. */
    accessPasswordHash: text('access_password_hash'),
    accessTags: jsonb('access_tags').$type<string[]>().notNull().default([]),
    /**
     * Optional host pack (plain text, no FK). Social uses `product:social`.
     * Empty = standalone site event.
     */
    hostModule: text('host_module').notNull().default(''),
    /**
     * Host kind when hosted: `group` | `page` (Social). Empty = standalone.
     */
    hostKind: text('host_kind').notNull().default(''),
    /** Host entity id (Social group/page id). Plain text, no FK. */
    hostId: text('host_id').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_events_status_idx').on(table.status),
    index('sf_events_starts_at_idx').on(table.startsAt),
    index('sf_events_venue_id_idx').on(table.venueId),
    index('sf_events_slug_idx').on(table.slug),
    index('sf_events_listed_idx').on(table.listed),
    index('sf_events_featured_idx').on(table.featured),
    index('sf_events_category_id_idx').on(table.categoryId),
    index('sf_events_merchant_user_id_idx').on(table.merchantUserId),
    index('sf_events_organizer_user_id_idx').on(table.organizerUserId),
    index('sf_events_series_id_idx').on(table.seriesId),
    index('sf_events_host_idx').on(table.hostModule, table.hostKind, table.hostId),
  ],
)

/**
 * Standing event-manager team for one organizer.
 * One assignment covers every event of that organizer.
 * Plain text user ids; no FK.
 */
export const sfEventOrganizerManagers = pgTable(
  'sf_event_organizer_managers',
  {
    organizerUserId: text('organizer_user_id').notNull(),
    managerUserId: text('manager_user_id').notNull(),
  },
  (table) => [
    primaryKey({
      name: 'sf_event_organizer_managers_pk',
      columns: [table.organizerUserId, table.managerUserId],
    }),
    index('sf_event_organizer_managers_manager_idx').on(table.managerUserId),
  ],
)

/**
 * Shared party profiles — organizers / speakers / sponsors (not a mini-CRM).
 * Linked from events via jsonb id lists.
 */
export const sfEventParties = pgTable(
  'sf_event_parties',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull().default('Untitled'),
    /** organizer | speaker | sponsor | other — default role hint; events may still attach any party. */
    kind: text('kind').notNull().default('organizer'),
    url: text('url').notNull().default(''),
    blurb: text('blurb').notNull().default(''),
    avatarMediaId: text('avatar_media_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_event_parties_kind_idx').on(table.kind),
    index('sf_event_parties_name_idx').on(table.name),
  ],
)

/**
 * Ticket tiers / slots per event.
 * `kind`: general | faction.
 */
export const sfEventTicketTiers = pgTable(
  'sf_event_ticket_tiers',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id')
      .notNull()
      .references(() => sfEvents.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default('Ticket'),
    /** Card blurb on the public event page (falls back to description). */
    shortDescription: text('short_description').notNull().default(''),
    description: text('description').notNull().default(''),
    kind: text('kind').notNull().default('general'),
    capacity: integer('capacity'),
    /** Max tickets (guests) allowed on a single booking for this tier; null = default cap. */
    maxPerBooking: integer('max_per_booking'),
    /** Numeric base price (major units). Null = no amount; display may still use priceLabel. */
    price: integer('price'),
    /**
     * Optional member price (major units) when the buyer has `events.member`.
     * Null = no member override (public price path).
     */
    memberPrice: integer('member_price'),
    /**
     * Optional group prices: `{ groupId, price }` — first matching active
     * subscription audience group wins (then member, then public).
     */
    groupPrices: jsonb('group_prices')
      .$type<Array<{ groupId: string; price: number }>>()
      .notNull()
      .default([]),
    /**
     * Ticket-type modifier value. Mode is `price_modifier_mode`.
     * Amount = major units; percent = points of the price in effect.
     */
    priceModifier: integer('price_modifier').notNull().default(0),
    /** `amount` | `percent` — typed in one field (`500` vs `10%`). */
    priceModifierMode: text('price_modifier_mode').notNull().default('amount'),
    /** Optional display text that overwrites the formatted price on public cards. */
    priceLabel: text('price_label').notNull().default(''),
    /**
     * Same JSON shape as the event rules. Checkout quotes the event bands.
     * `{ time: bands[], sold }` — sold stays one rule.
     */
    priceRules: jsonb('price_rules')
      .$type<TierPriceRules>()
      .notNull()
      .default(EVENT_PRICE_RULES_DEFAULT),
    /** Public card title (h3) color — hex or empty for theme default. */
    titleColor: text('title_color').notNull().default(''),
    /** Public card border color — hex or empty for theme default. */
    borderColor: text('border_color').notNull().default(''),
    /** Public card background color — hex or empty for theme default. */
    backgroundColor: text('background_color').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_event_ticket_tiers_event_id_idx').on(table.eventId),
    index('sf_event_ticket_tiers_sort_idx').on(table.eventId, table.sortOrder),
  ],
)

/**
 * Event registration rows (Forms event-registration → onSubmitted).
 * Status: registered | pending | waitlisted | pending_payment | cancelled.
 */
export const sfEventRegistrations = pgTable(
  'sf_event_registrations',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id')
      .notNull()
      .references(() => sfEvents.id, { onDelete: 'cascade' }),
    ticketTierId: text('ticket_tier_id').references(() => sfEventTicketTiers.id, {
      onDelete: 'set null',
    }),
    submissionId: text('submission_id'),
    userId: text('user_id'),
    name: text('name').notNull().default(''),
    email: text('email').notNull().default(''),
    guests: integer('guests').notNull().default(1),
    attendance: text('attendance').notNull().default('in_person'),
    notes: text('notes').notNull().default(''),
    status: text('status').notNull().default('registered'),
    /** product:payments order id when tier requires payment. */
    paymentOrderId: text('payment_order_id'),
    /** Door check-in timestamp (manual staff mark). Null = not checked in. */
    checkedInAt: timestamp('checked_in_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_event_registrations_event_id_idx').on(table.eventId),
    index('sf_event_registrations_tier_id_idx').on(table.ticketTierId),
    index('sf_event_registrations_email_idx').on(table.email),
    index('sf_event_registrations_status_idx').on(table.status),
    index('sf_event_registrations_payment_order_id_idx').on(table.paymentOrderId),
    index('sf_event_registrations_checked_in_at_idx').on(table.checkedInAt),
  ],
)

/**
 * Organizer loyalty book. One organizer may have several books.
 * Progress is counted from registrations and check-in — not a second attendance store.
 */
export const sfEventMembershipBooks = pgTable(
  'sf_event_membership_books',
  {
    id: text('id').primaryKey(),
    /** Member who owns this book. Empty is unused; create sets the organizer. */
    organizerUserId: text('organizer_user_id').notNull().default(''),
    title: text('title').notNull().default('Untitled book'),
    published: pgBoolean('published').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_event_membership_books_organizer_user_id_idx').on(table.organizerUserId),
    index('sf_event_membership_books_published_idx').on(table.published),
  ],
)

/**
 * Discount rule on a membership book.
 * Kind: all | categories | fields | avenues | game_count | avenue_visits.
 * Amount or percent. Count kinds store incremental bands; highest matching band wins.
 */
export const sfEventMembershipRules = pgTable(
  'sf_event_membership_rules',
  {
    id: text('id').primaryKey(),
    bookId: text('book_id')
      .notNull()
      .references(() => sfEventMembershipBooks.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull().default('all'),
    /** Category ids, field ids, or avenue ids. Empty for `all` and organizer-wide game count. */
    scopeIds: jsonb('scope_ids').$type<string[]>().notNull().default([]),
    /** `amount` | `percent` — used when the kind is not a count band. */
    mode: text('mode').notNull().default('amount'),
    /** Major units off, or percent points off. Stored as a positive discount. */
    value: integer('value').notNull().default(0),
    /**
     * Incremental count bands: `{ threshold, mode, value }[]`.
     * Highest matching threshold wins. Empty for non-count kinds.
     */
    bands: jsonb('bands')
      .$type<Array<{ threshold: number; mode: string; value: number }>>()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_event_membership_rules_book_id_idx').on(table.bookId),
    index('sf_event_membership_rules_kind_idx').on(table.kind),
  ],
)

/**
 * Level on a membership book. Threshold is counted games (checked-in
 * registrations on this organizer’s events). Optional badge is a Media id.
 */
export const sfEventMembershipLevels = pgTable(
  'sf_event_membership_levels',
  {
    id: text('id').primaryKey(),
    bookId: text('book_id')
      .notNull()
      .references(() => sfEventMembershipBooks.id, { onDelete: 'cascade' }),
    /** Counted games required to earn this level. */
    threshold: integer('threshold').notNull().default(1),
    badgeTitle: text('badge_title').notNull().default(''),
    /** Optional Media id from the organizer library. Empty = no image. */
    badgeMediaId: text('badge_media_id').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_event_membership_levels_book_id_idx').on(table.bookId),
    index('sf_event_membership_levels_threshold_idx').on(table.bookId, table.threshold),
  ],
)

/**
 * Award written when a member’s progress crosses a level threshold.
 * One row per user + book + level. Profiles does not store the award.
 */
export const sfEventMembershipAwards = pgTable(
  'sf_event_membership_awards',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    bookId: text('book_id')
      .notNull()
      .references(() => sfEventMembershipBooks.id, { onDelete: 'cascade' }),
    levelId: text('level_id')
      .notNull()
      .references(() => sfEventMembershipLevels.id, { onDelete: 'cascade' }),
    awardedAt: timestamp('awarded_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('sf_event_membership_awards_user_book_level_uidx').on(
      table.userId,
      table.bookId,
      table.levelId,
    ),
    index('sf_event_membership_awards_user_id_idx').on(table.userId),
    index('sf_event_membership_awards_book_id_idx').on(table.bookId),
    index('sf_event_membership_awards_level_id_idx').on(table.levelId),
  ],
)
