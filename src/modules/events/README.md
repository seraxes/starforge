# product:events

Layer: advanced

Status: shipped as **`@seraxes/module-events`**. Host keeps thin manifests, schema, messages (for codegen), pack CSS, and public-door / page / route / particle shims. Forms, Media, and the rich editor stay in the core tree behind their doors. Payments, Profiles, and Maps are packages reached only through `@/modules/payments/api`, `@/modules/profiles/api.server`, and `@/modules/maps/api`. Social stays behind its public door. Never call `getMailer()`.

The **event-*** particles (list, upcoming, calendar, featured, mini-calendar, detail, countdown) ship inside the same package (not extra `@seraxes` packs).

Events + venues + registration + ticket tiers + parties. Requires: `product:forms`, `product:media`, `product:rich-editor`, `product:payments`, `product:profiles`, `product:maps`. `optionalRequires`: `product:email-manager`, `form`, `product:social`.

Tables: `sf_venues`, `sf_event_categories`, `sf_events`, `sf_event_organizer_managers`, `sf_event_membership_books`, `sf_event_membership_rules`, `sf_event_membership_levels`, `sf_event_membership_awards`, `sf_event_parties`, `sf_event_ticket_tiers`, `sf_event_registrations`. Schema stays in this host folder for the Drizzle glob; the package imports it and does not declare the tables again. Migrations stay in Core.

## Owns

### Public view CSS

- **`events.css`** — all `.sf-event*` / `.sf-events*` public hub, cards, detail, particles, registration, account list, and event live-map wrapper chrome. Listed on `manifest.styles`; loaded through `@/generated/module-styles`.
- Not Skin / outline Layout Styles (brand + section styles only). Not parked only in `styles.css` (platform `:root` + shared `.sf-public-btn*` stay there). Admin Events list/editor chrome still lives in `styles.css` / `core-chrome` for now.
- Decision: [2026-11-29-css-ownership-layers](../../../docs/project-context/docs/decisions/2026-11-29-css-ownership-layers.md).

### Domain

- Events + venues + registration + ticket tiers + parties (`sf_venues` / `sf_events` / …)
- **Write gate (`viewerMayEditEvent`):** staff (`isAppAdmin` or ACL `admin.events` edit) may edit any event. Staff Edit stays `/admin/events`. Organizer owns own events via `organizerUserId` (create grant stays subscription `events.manage`). Event managers are a standing team on `sf_event_organizer_managers` — one assignment covers every event of that organizer. Decide order: staff → `organizerUserId` → standing team → deny. A standing-team manager may write those events without `admin.events`. A manager without `events.manage` creates nothing. Managers edit; they do not assign other managers. `managerUserIds` stays in schema for staff and backfill. Empty `organizerUserId` is staff-owned.
- **Place gate (`viewerMayManageVenue`):** staff, or venue `ownerUserId` equals the viewer. Add / edit / delete own field or avenue: organizer with `events.manage`, or staff. Managers pick; they do not manage places.
- **AI Draft description (slice 6):** Events setting `aiDraftEnabled` (default off). **Draft description** sits on the Description section of public create/edit and admin edit. The button never auto-runs, never auto-publishes, and never writes the event row. The draft lands in the editor; if the description already has text, the editor confirms replace. Prompt uses title, category, venue name/address, start/end, capacity, and short organizer notes — no database dump. RateLimiter per user. Soft-fail with a short error. Off or missing key hides the button. Events stay usable.
- **Public registrant desk (slice 7):** `/[locale]/events/[slug]` shows a registrant desk only when `viewerMayEditEvent`. Organizer and standing-team manager both use it. A stranger sees the public event only. The desk lists this event’s registrants (name, username, ticket type, guests, status, check-in, games, visits, level, badge). Search is username (Profiles `handle`), plus name and email. Identity is resolved through `@/modules/profiles/api.server` (`searchPublicPersonas` / `getPersonaByHandle` / `getPersonas`); handles are not copied onto registration rows. Search finds the member, then the registration on **this** event; if that member has no row, the desk offers Add. Edit opens status, ticket type, guests, attendance, and notes and writes through the same `updateEventRegistration` store as admin. Approve / cancel use the same status set as admin. Paid-seat refunds stay Payments. Check-in is on the same desk. Edit never opens another event’s registration from this page. RateLimiter on writes. Public session only — the page does not call `requireAdminArea`. Staff may use this desk or `/admin/events/registrants`. Admin registrants stay under `/admin`. Manager sees membership-book progress, the member’s level, and the badge on this desk and does not edit book rules or levels.
- **Membership books (slice 8):** Events owns organizer loyalty books. Tables `sf_event_membership_books` (`organizerUserId`, title, published; one organizer may have several books) and `sf_event_membership_rules`. Rule kinds: all events of this organizer; chosen event categories; chosen fields; chosen avenues; incremental game-count bands; incremental avenue-visit bands. Amount or percent. Percent is of the price in effect after group / member / public base and event time / sold rules. Amount subtracts major units. Quote floor is 0. A game is a checked-in registration on a matching event. A visit is a checked-in registration at a matching field or avenue. Cancelled and no-show do not count. Registration without check-in does not count. One book discount applies: the best matching rule for that buyer and event. Books do not stack. `quoteTierMajor` / checkout re-resolve the buyer’s book discount server-side. Never trust a client total. Payments coupons still apply later at checkout and are not applied inside `quoteTierMajor`. Public `/[locale]/account/events/books`: organizer create / edit / publish own books and rules. Member sees books they have progress on. Subscriptions still owns paid plans and `events.member`. Site-wide staff loyalty books stay later.
- **Level badges (slice 9):** Tables `sf_event_membership_levels` (book id, threshold, badge title, optional badge Media id from the organizer library) and `sf_event_membership_awards` (`userId`, book id, level id, awarded at). Organizer sets levels on own book. Manager does not edit levels. A level threshold is counted games — the same check-in counts as slice 8. When progress crosses a threshold, Events writes one award. A second check-in at the same level does not duplicate the award. Unique on user + book + level. Check-in writes awards; a failed award does not undo check-in. Member sees earned badges on `/[locale]/account/events/books`. Manager sees a member’s level and badge on the registrant desk. Badge images stay Media ids. Profiles does not store the award. Showing badges on the public profile is later.
- **Public manage (slices 2–5):** `/[locale]/account/events/manage` list, `/[locale]/account/events/new` create, `/[locale]/account/events/manage/[eventId]` edit, `/[locale]/account/events/manage/team` standing-team desk, `/[locale]/account/events/venues` own fields and avenues, `/[locale]/account/events/venues/new` add, `/[locale]/account/events/venues/[venueId]` edit. Public session only — these routes do not call `requireAdminArea`. Basic section stays open: title, category, cover (organizer library via `MemberMediaPicker`), starts/ends/timezone, field or avenue, optional registration opens / closes, description, capacity, price. Collapsed sections start closed; opening a section saves those fields; a closed section keeps the stored values. **More listing:** status, listed, access password, who can see; Featured is staff only. **Registration:** waitlist, require approval, registration form override, signup note, terms URL. Event manager is a Navigation module view (`/account/events/manage`); manage pages do not mount Profile account tabs. **Tickets and pricing:** ticket types, time bands, sold rule, member / group prices (same Events price rules and tier writes). **Recurring:** same finite series expand as admin create. **Gallery:** extra images from the organizer library (`/account/media`). **Self-service:** cancel, Switch-to, refund request flag. **People:** public organizer parties; manager assignment stays on `/account/events/manage/team`. **Payments:** merchant collect; hidden when the organizer has no collect capability. New organizer events start as draft; Publish is on the same page. After a public save the editor stays on the public path. Attendee `/[locale]/account/events` stays the registration list. Staff list title and Edit stay `/admin/events/[id]`. Staff venue Edit stays `/admin/events/venues`.
- **Fields and avenues:** `sf_venues.kind` is `venue` | `field` | `avenue`. Existing rows stay `venue`. `ownerUserId` empty = site venue; organizer create sets the signed-in organizer. Organizer add uses name, kind, address, description, cover, gallery, latitude, longitude, and the Maps `VenueLocationMap` pin. Cover / gallery open the organizer library (upload, pick, folders). Event form picker lists published site venues plus that organizer’s fields and avenues. A manager editing that organizer’s event sees the same picker. Delete is refused while an event still uses the place. Staff `/admin/events/venues` lists every venue and may set kind and owner.
- Categories, waitlist, door check-in, finite recurring series, layout particles
- Hosted-event fields (`hostModule` / `hostKind` / `hostId`) for Social groups and pages
- Event pricing / `quoteTierMajor` (including membership-book discount); seat hold and fulfillment on paid / fail / expire / refund (`payment-bridge.ts`)
- Registration emails (`product:events/*` seeds + `emitEmailTrigger` / `enqueueEmailBroadcast`)
- `ensureEventRegistrationFormSeeded`, `ensureEventsMapCatalog` (via `bootEvents`)

**Social host fields** — plain-text `hostModule` / `hostKind` (`group` | `page`) / `hostId` on `sf_events`. Social lists and links create through `@/modules/events/api` with `hostModule = product:social`. Create deep-links `/admin/events?create=1&hostModule=…` — editor stays Events. Missing host id is refused. No second calendar inside Social.

- Admin: list (Add+ collapsed → filters → EB-style table) → `/admin/events/[id]` card mosaic (Apply / Save / Cancel)
- **Recurring (finite series):** Recurring card on **Add +** and **edit** — daily / weekly / monthly with count or until-date. Expands once into concrete `sf_events` rows linked by `seriesId` (own capacity/registrants). Edit expand copies ticket types onto extra dates. Registration windows shift with each start. Pattern stored on the series root. Already-linked dates show series summary (read-only). Not a live RRULE engine; group edit across dates is later. Duplicate on the edit toolbar stays a one-off copy.
- Venues: same Add+/table pattern; kind, owner, description (Rich Editor), gallery, Leaflet pin picker via product:maps. Staff lists every venue.
- **TacMap catalog:** `bootEvents` calls `ensureEventsMapCatalog` (generated `runModuleBoot`). That registers venue pins, admin event labels, and roster reads on `product:maps`. Seeding a room loads faction tiers and registrations here, then calls Maps `replaceRoomRoster`. Maps does not import Events. The catalog is not registered while Events is toggled off.
- Parties, ticket tiers, registrants, manual door check-in, module settings
- Registration window (`registrationOpensAt` / `ClosesAt`), prevent-duplicate setting
- **Self-service my registration:** `/[locale]/events/[slug]/registration` + account list `/[locale]/account/events`. Organizer sets clear per-event flags: `selfCancelEnabled` (cancel without refund) and `switchEnabled` (one-step Switch-to for paid and unpaid seats), optional shared `cancellationClosesAt` hard close, and optional `selfCancelRefund` (confirmed refund request via Payments stub — not auto). Free cancel frees the seat + waitlist promote. Paid cancel always cancels the seat; refund only when flag + user confirm. Switch-to keeps the existing payment on the seat and refuses a higher quoted price. Ticket cards: current tier **Edit / Cancel**; other open tiers **Switch to**.
- **Door check-in (Premium organizer):** `/admin/events/check-in` — search by name, or scan the attendee QR (deep-links `?eventId=&registrationId=` and focuses Check in). Stores `checkedInAt` on `sf_event_registrations`; shown on Registrants list. Confirmed seats show a QR on **My registration** and signed public ticket `/[locale]/events/ticket/[id]?t=` (email `{{ticketUrl}}`). GPS geofence / Bluetooth beacon later (also Premium). Organizer premium (`product:subscriptions` `events.manage`) opens `/admin/events` the same as ACL `admin.events`.
- **Member / group ticket price:** optional `memberPrice` + `groupPrices` on tiers. Checkout and `quoteTierMajor` call `resolveAudience` from Subscriptions (player premium / plan group ids). Public card still shows the default price label.
- **Membership-book quote law:** after group / member / public base and event time / sold rules, checkout re-resolves the buyer’s best matching published book rule for that organizer’s event. A stranger’s book does not change another organizer’s price. An unpublished book does not discount. Coupons apply later in Payments.
- Public **hub** (`/[locale]/events`): four clean views only — Upcoming (cards) / Calendar / Map / List (`?view=`). Category chips filter those views (`?category=`). Not a mega-page with side widgets.
- **Categories** (`/admin/events/categories`): editorial labels with a slug, translatable title and description (content-locale files `events/{id}.json`), custom viewing ACL, and a Forms registration form. Events in the category use that form unless the event picks another. Category ACL is an extra gate on top of the event’s own tags. Unpublished categories stay off the hub.
- Layout **particles** (place anywhere): `event-featured` (rotating carousel of `featured` events), `event-mini-calendar`, `event-calendar`, `event-upcoming`, `event-list` (table), `event-detail`, `event-countdown`
- Event flag **Featured** (admin Visibility) feeds the featured particle only. It is not a category.
- Calendar cells: title, seats `occupied/capacity`, venue; optional thumbnails (`?thumbs=1` on hub, or particle cog)
- Public **detail** sections: header/badges, quick actions, description, details, ticket / faction **area cards** (Register one-click from profile), location (+ map), parties, gallery. Registration uses the event’s form, else the category’s form, else Forms `event-registration`
- Area-card Register: session + complete contact → instant signup for that tier when the event form only needs basic user data (name, email, phone, default guests / attendance / notes). Extra **required** fields, required terms, or captcha open that event’s registration form. Header Register with no team chosen opens the form when extra required fields exist; silent signup with ticket types asks the member to pick a team. Clicking a team card does not open the form. Guests → login with return, then the form. Forms owns the field schema. Admin / developer (and the public event editor) assign a Forms definition on the event or on the event category (`registrationFormId`); empty event uses the category form, then shared `event-registration`. Waitlist / capacity stay per event.
- Event **Pricing** card: base price, currency, time-left bands (shortest matching window wins) and one sold-count rule (amount or % of the price in effect). Ticket types: own price (replaces the event base when set) plus one modifier field (`500` amount, `10%` percent). Optional `priceLabel` overrides the card text; checkout uses `quoteTierMajor`. Registration-form option / checkbox `priceAmount` adds on at checkout. Forms is a required dependency. `ensureEventRegistrationFormSeeded` stays in Events: Events settings load and save, the Events list and categories admin, and `bootEvents` (generated `runModuleBoot`). Forms admin does not seed it.
- Waitlist: per-event toggle; Join waitlist on sold-out cards; FIFO promote when a registered seat frees; Email Manager seed for `product:events/waitlist-promoted` (Events settings → Seed registration emails + form)
- **Require approval** (per event, off by default): a signup that would be `registered` lands as `pending` and holds the seat until an admin sets it registered (Registrants → Approve, or the status field). Paid tiers still hold as `pending_payment` until paid, then `pending` when the gate is on. Waitlist join and FIFO promote to `registered` stay as they are. `product:events/registered`, the attendee reminder, and the door QR wait until `registered`. Organizers get `organizer-notify` while the row is pending.
- **Registration emails (Email Manager):** seeds + `emitEmailTrigger` for `product:events/registered`, `waitlist-promoted`, `organizer-notify` (event managers), `attendee-reminder` (JobRunner ~24h before `startsAt`), and `registrant-cancelled`. Signup stays one-to-few; admin **Email registrants** on the Registrants toolbar queues a paced broadcast (`enqueueEmailBroadcast`, `sourceKey` `events:<eventId>`) for `registered` rows only — never `getMailer()` from Events.
- ICS download; View ACL + listed / access password; ticket types per-event (shortDescription blurb)
- **Paid tickets (closed loop):** priced tiers hold as `pending_payment`, hand off to Payments `/[locale]/checkout/[orderId]` (gateway redirect or offline instructions). Form submit and one-click Register both return that same-origin path. On paid → `registered`, or `pending` when the event requires approval; on fail/expire/refund → `cancelled`. Checkout start failure cancels the hold. Free / waitlisted tiers stay immediate. See [`payment-bridge.ts`](../../../packages/module-events/src/payment-bridge.ts).
- **Abandoned online checkout:** a JobRunner sweep (`events.abandoned-checkout-sweep`, when Events boot runs and about once a minute) asks Payments to expire Barion / Stripe / PayPal orders still open after `checkoutTtlMinutes`. The existing payment hook then cancels that `pending_payment` row and promotes the waitlist. Pay at entrance, cash, and bank transfer stay `awaiting_offline` until staff mark them paid. A hold that never received an order id is cancelled the same way after that TTL. Paid orders are left as they are. **While Events is toggled off, boot does not arm the sweep** (`__sfEventsAbandonedCheckoutSweep` stays unset). Seats already stuck in `pending_payment` stay stuck until Events is enabled and the process boots again. Turning Events off does not release those holds, and it does not start a sweep that would.
- **Registrant CSV export** (admin): one event via `/api/admin/events/registrants/export?eventId=` — same list/statuses as Registrants (`registered` / `pending` / `waitlisted` / `pending_payment` / `cancelled`); columns name, email, ticket type, guests, status, paid amount (Payments order gross when `paymentOrderId` is set)

## Consumes

- **`product:payments`** — paid tickets via `payment-bridge.ts`; forward `couponCode` only (never discount in `quoteTierMajor`)
- **`product:forms`** — registration form definitions; required dependency; Events seeds `event-registration`
- **`form`** (`optionalRequires`) — Form particle pack for layout placement
- **`product:maps`** — venue Leaflet pin / TacMap catalog; Maps does not import Events
- **`product:email-manager`** (`optionalRequires`) — `emitEmailTrigger` / `enqueueEmailBroadcast`; never `getMailer()` from Events
- **`product:media`**, **`product:rich-editor`**, **`product:profiles`** — gallery, venue description, one-click Register from profile
- **`product:subscriptions`** — `resolveAudience` for member / group tier prices; `events.manage` for organizer premium (not a hard require; resolve via Core/door when on)
- **`product:social`** (`optionalRequires`; via `loadModuleDoor('social-api-server')` / soft-import) — after a successful create/update with `status=published`, Events calls `publishActivity` (`event.published`) with a title / href / cover snapshot. Public event detail soft-mounts Social’s shared comment controls (`HostConversationMount`); Social off → no form and no error. Events exposes `viewerMayAccessEventConversation` / `viewerMayModerateEventConversation` on `events-api` for Social’s host gates. No static import of Social store / schema / actions. Social may also list/link create via the Events door (`hostModule`); it does not own event rows.
- **Core `LlmProvider`** — `complete({ system, prompt, maxTokens })` from `@/core/llm`. Events is why the port is in the tree. Console adapter in local/dev. A real adapter ships only when its key already exists in env. Secrets stay in env / Environment overlay — never Site Settings. Events does not hard-code a vendor.

## Public door

Door id `events-api` on `@/modules/events/api` (Social hosted calendars via `loadModuleDoor`):

```ts
import {
  EVENT_HOST_KINDS,
  SOCIAL_EVENTS_HOST_MODULE,
  buildHostedEventCreateHref,
  buildHostedEventEditHref,
  createEvent,
  findEventById,
  isEventHostKind,
  listEventsForHost,
  parseEventHost,
  resolveSocialEventHost,
} from '@/modules/events/api'
```

`@/modules/events/api.server` — boot / Maps catalog / ICS / form hooks / account export, hide, and purge (`loadModuleDoor('events-api-server')`):

```ts
import {
  buildEventIcs,
  ensureEventRegistrationFormSeeded,
  ensureEventsFormHooks,
  ensureEventsMapCatalog,
  exportOwnEventsRecord,
  findEventById,
  findPublishedEventByPublicKey,
  findVenueById,
  hideOwnedEventsContent,
  purgeOwnEventsRecord,
  viewerPassesEventPassword,
  viewerPassesEventVisibility,
} from '@/modules/events/api.server'
```

Consumer list/create hosting uses `api`; boot, Maps catalog, ICS (`/api/events/:id/ics`), form hooks, and account doors use `api.server`. Hide keeps every Events-owned row (public absence uses Core `sf_users.hiddenAt`). Purge runs only when Core retention asks. Staff accounts stay refused on the member hide path. The registry lists every table Events owns (`sf_venues`, `sf_events`, `sf_event_*`). Site catalogs (`sf_event_categories`, `sf_event_parties`) stay. Pack off → export is null and hide / purge return `disabled`. The event editor stays `/admin/events`.

## Admin surfaces

- `/admin/events`, `/admin/events/[eventId]`, `/admin/events/categories`, `/admin/events/venues`, `/admin/events/parties`, `/admin/events/tiers`, `/admin/events/registrants`, `/admin/events/check-in`, `/admin/events/settings`
- ACL area `events` (`admin.events`)
- Dashboard widget `events.upcoming`
- Public: `/[locale]/events`, `/[locale]/events/[slug]` (registrant desk when `viewerMayEditEvent`), `/[locale]/events/[slug]/registration`, `/[locale]/events/ticket/[registrationId]`; account host page `account-events`
- Public manage: `/[locale]/account/events/manage`, `/[locale]/account/events/new`, `/[locale]/account/events/manage/[eventId]`, `/[locale]/account/events/manage/team`, `/[locale]/account/events/venues`, `/[locale]/account/events/venues/new`, `/[locale]/account/events/venues/[venueId]`, `/[locale]/account/events/books`, `/[locale]/account/events/books/[bookId]`. Organizer media: `/[locale]/account/media`. Attendee signups stay `/[locale]/account/events`.

## Boot and jobs

`bootEvents` (generated `runModuleBoot`) when Events is enabled: `ensureEventsFormHooks`, payment consumer hook + `ensureEventsPaymentHookReady`, `ensureAbandonedCheckoutSweep` (`events.abandoned-checkout-sweep` ~1m), `ensureEventsReminderJob` (attendee reminder ~24h before `startsAt`), `ensureEventsMapCatalog`, `ensureEventRegistrationFormSeeded`. Returns immediately when Events is off — map catalog and abandoned-checkout sweep are not armed.

## Known gaps

### Visibility (later)

| Gate | Intent |
| --- | --- |
| **Association / team / club** | Later — membership source on `AccessViewer` (new tag kind or enriched `groupIds`); no Events-only UI until that source exists |

### Organizer ops

- Calendar subscribe feed (ICS collection)
- Check-in: GPS geofence (venue/event pin) and Bluetooth beacon auto check-in (Premium; name + QR shipped)
- Sports / championship bracket views (later under Events → sport module)
- Per-event prevent-duplicate override
- Helper vs manager capability split

### Boundary

Slot kinds are choosable: **Ticket type**, **Booking type**, **Faction**, plus names an admin adds. That chooser is decided and not built. Code today is only `general | faction`. Milsim sheets, association membership, and TEÁOR stay Hero data. Do not add those columns to `sf_events_*` or turn event categories into them. Do not build the chooser ahead of the commercial order in [architecture-current](../../../docs/project-context/docs/architecture-current.md).

### Deferred by design

- Live RRULE evaluation / infinite background generate; per-date price overrides; group edit scopes (this / following / all) on the edit toolbar
- Deposit / token pay — **Hero** ASN currency, not an Events price rule. Events keeps real-money ticket prices; Hero may later cover part or all of a selected event.

### Payments (consume — system-wide)

Paid tickets consume shared **`product:payments`** via [`payment-bridge.ts`](../../../packages/module-events/src/payment-bridge.ts) — not an Events checkout UI. Buyer handoff is Payments public checkout. Receipts: Email Manager `product:payments/*`. Seat confirmation mail: `product:events/registered` after paid (or immediately for free/waitlist; after admin approval when that gate is on). **Coupons:** Payments owns codes (`/admin/payments/coupons`); Events only collects/forwards `couponCode` on registration / quick-register — never apply discounts in `quoteTierMajor`. See [payments-cart-plan](../../../docs/project-context/docs/payments-cart-plan.md) and `sf-payments-module`.

### Schema migrations

- `0013` event `featured` boolean (+ index)
- `0016` ticket tier `short_description`
- `0019` tier `price` + `price_modifier`; event `waitlist_enabled`
- `0021` registration `payment_order_id`
- `0028` registration `checked_in_at`
- Coupons: Payments migration `0029_pay_coupons` — run `npm run db:migrate`
- `0030` event `cancellation_closes_at` + `self_cancel_refund` (self-service cancel / Switch-to)
- `0042` event `self_cancel_enabled` + `switch_enabled` (separate admin toggles; backfill from deadline)
- `0031` event `cover_media_ids` + `cover_display_mode` (Premium random/rotate UI; public playback later)
- `0032` `sf_event_categories` + event `category_id` + `registration_form_id`
- `0058` event category `parent_id` (sub-categories)
- `0033` event `price_rules.time` is a list of time-left bands (sold stays one rule)
- `0034` event `require_approval` (optional signup approval gate)
- `0036` Subscriptions `sf_sub_plans` / `sf_sub_periods` (product:subscriptions)
- `0037` tier `member_price` + `group_prices` (player-premium audience pricing)
- `0040` event `series_id` + `series_pattern` (finite recurring create)
- `0115` event `organizer_user_id` + `sf_event_organizer_managers` (backfill owner from first `managerUserIds` entry; copy those ids onto the standing team)
- `0116` venue `kind` + `owner_user_id` (existing rows stay `venue`; empty owner = site venue)
- `0117` media category `owner_user_id` (empty = site folder; organizer slugs unique inside that owner)
- `0118` `sf_event_membership_books` + `sf_event_membership_rules` (organizer loyalty books and discount rules)
- `0119` `sf_event_membership_levels` + `sf_event_membership_awards` (level badges; unique award per user, book, and level)

History: `0004` venues/events → `0010` listed + access password hash (`0008` reg window, `0009` people/parties); `0011` venue `description` + `gallery_media_ids`. Run: `npm run db:migrate` (or `db:core:push`).

## Tests

`packages/module-events/src/registration-form-resolve.test.ts`, `registration-status.test.ts`, `abandoned-checkout-rules.test.ts`, `price-rules.test.ts`, `host.test.ts`, `edit-access.test.ts`, `public-manage.test.ts`, `venues.test.ts`, `organizer-media.test.ts`, `ai-draft.test.ts`, `public-registrants.test.ts`, `membership-books.test.ts`, `publish-social-activity.test.ts`, `seed-map-room-rows.test.ts`, `boot.test.ts`, `account.test.ts` (all in `test:unit`)
