# product:events

Layer: advanced

Status: shipped as **`@starforge/module-events`**. Host keeps thin manifests, schema, messages (for codegen), pack CSS, and public-door / page / route / particle shims. Forms, Media, and the rich editor stay in the core tree behind their doors. Payments, Profiles, and Maps are packages reached only through `@/modules/payments/api`, `@/modules/profiles/api.server`, and `@/modules/maps/api`. Social stays behind its public door. Never call `getMailer()`.

The **event-*** particles (list, upcoming, calendar, featured, mini-calendar, detail, countdown) ship inside the same package (not extra `@starforge` packs).

Events + venues + registration + ticket tiers + parties. Requires: `product:forms`, `product:media`, `product:rich-editor`, `product:payments`, `product:profiles`, `product:maps`. `optionalRequires`: `product:email-manager`, `form`, `product:social`.

Tables: `sf_venues`, `sf_event_categories`, `sf_events`, `sf_event_parties`, `sf_event_ticket_tiers`, `sf_event_registrations`. Schema stays in this host folder for the Drizzle glob; the package imports it and does not declare the tables again. Migrations stay in Core.

## Owns

### Public view CSS

- **`events.css`** — all `.sf-event*` / `.sf-events*` public hub, cards, detail, particles, registration, account list, and event live-map wrapper chrome. Listed on `manifest.styles`; loaded through `@/generated/module-styles`.
- Not Skin / outline Layout Styles (brand + section styles only). Not parked only in `styles.css` (platform `:root` + shared `.sf-public-btn*` stay there). Admin Events list/editor chrome still lives in `styles.css` / `core-chrome` for now.
- Decision: [2026-11-29-css-ownership-layers](../../../docs/project-context/docs/decisions/2026-11-29-css-ownership-layers.md).

### Domain

- Events + venues + registration + ticket tiers + parties (`sf_venues` / `sf_events` / …)
- Categories, waitlist, door check-in, finite recurring series, layout particles
- Hosted-event fields (`hostModule` / `hostKind` / `hostId`) for Social groups and pages
- Event pricing / `quoteTierMajor`; seat hold and fulfillment on paid / fail / expire / refund (`payment-bridge.ts`)
- Registration emails (`product:events/*` seeds + `emitEmailTrigger` / `enqueueEmailBroadcast`)
- `ensureEventRegistrationFormSeeded`, `ensureEventsMapCatalog` (via `bootEvents`)

**Social host fields** — plain-text `hostModule` / `hostKind` (`group` | `page`) / `hostId` on `sf_events`. Social lists and links create through `@/modules/events/api` with `hostModule = product:social`. Create deep-links `/admin/events?create=1&hostModule=…` — editor stays Events. Missing host id is refused. No second calendar inside Social.

- Admin: list (Add+ collapsed → filters → EB-style table) → `/admin/events/[id]` card mosaic (Apply / Save / Cancel)
- **Recurring (finite series):** Recurring card on **Add +** and **edit** — daily / weekly / monthly with count or until-date. Expands once into concrete `sf_events` rows linked by `seriesId` (own capacity/registrants). Edit expand copies ticket types onto extra dates. Registration windows shift with each start. Pattern stored on the series root. Already-linked dates show series summary (read-only). Not a live RRULE engine; group edit across dates is later. Duplicate on the edit toolbar stays a one-off copy.
- Venues: same Add+/table pattern; description (Rich Editor), gallery, Leaflet pin picker via product:maps
- **TacMap catalog:** `bootEvents` calls `ensureEventsMapCatalog` (generated `runModuleBoot`). That registers venue pins, admin event labels, and roster reads on `product:maps`. Seeding a room loads faction tiers and registrations here, then calls Maps `replaceRoomRoster`. Maps does not import Events. The catalog is not registered while Events is toggled off.
- Parties, ticket tiers, registrants, manual door check-in, module settings
- Registration window (`registrationOpensAt` / `ClosesAt`), prevent-duplicate setting
- **Self-service my registration:** `/[locale]/events/[slug]/registration` + account list `/[locale]/account/events`. Organizer sets clear per-event flags: `selfCancelEnabled` (cancel without refund) and `switchEnabled` (one-step Switch-to for paid and unpaid seats), optional shared `cancellationClosesAt` hard close, and optional `selfCancelRefund` (confirmed refund request via Payments stub — not auto). Free cancel frees the seat + waitlist promote. Paid cancel always cancels the seat; refund only when flag + user confirm. Switch-to keeps the existing payment on the seat and refuses a higher quoted price. Ticket cards: current tier **Edit / Cancel**; other open tiers **Switch to**.
- **Door check-in (Premium organizer):** `/admin/events/check-in` — search by name, or scan the attendee QR (deep-links `?eventId=&registrationId=` and focuses Check in). Stores `checkedInAt` on `sf_event_registrations`; shown on Registrants list. Confirmed seats show a QR on **My registration** and signed public ticket `/[locale]/events/ticket/[id]?t=` (email `{{ticketUrl}}`). GPS geofence / Bluetooth beacon later (also Premium). Organizer premium (`product:subscriptions` `events.manage`) opens `/admin/events` the same as ACL `admin.events`.
- **Member / group ticket price:** optional `memberPrice` + `groupPrices` on tiers. Checkout and `quoteTierMajor` call `resolveAudience` from Subscriptions (player premium / plan group ids). Public card still shows the default price label.
- Public **hub** (`/[locale]/events`): four clean views only — Upcoming (cards) / Calendar / Map / List (`?view=`). Category chips filter those views (`?category=`). Not a mega-page with side widgets.
- **Categories** (`/admin/events/categories`): editorial labels with a slug, translatable title and description (content-locale files `events/{id}.json`), custom viewing ACL, and a Forms registration form. Events in the category use that form unless the event picks another. Category ACL is an extra gate on top of the event’s own tags. Unpublished categories stay off the hub.
- Layout **particles** (place anywhere): `event-featured` (rotating carousel of `featured` events), `event-mini-calendar`, `event-calendar`, `event-upcoming`, `event-list` (table), `event-detail`, `event-countdown`
- Event flag **Featured** (admin Visibility) feeds the featured particle only. It is not a category.
- Calendar cells: title, seats `occupied/capacity`, venue; optional thumbnails (`?thumbs=1` on hub, or particle cog)
- Public **detail** sections: header/badges, quick actions, description, details, ticket / faction **area cards** (Register one-click from profile), location (+ map), parties, gallery. Registration uses the event’s form, else the category’s form, else Forms `event-registration`
- Area-card Register: session + complete contact → instant signup for that tier; gaps / terms / captcha → form prefilled (`?tier=`); guests → login with return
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

`@/modules/events/api.server` — boot / Maps catalog / ICS / form hooks:

```ts
import {
  buildEventIcs,
  ensureEventRegistrationFormSeeded,
  ensureEventsFormHooks,
  ensureEventsMapCatalog,
  findEventById,
  findPublishedEventByPublicKey,
  findVenueById,
  viewerPassesEventPassword,
  viewerPassesEventVisibility,
} from '@/modules/events/api.server'
```

Consumer list/create hosting uses `api`; boot, Maps catalog, ICS (`/api/events/:id/ics`), and form hooks use `api.server`. The event editor stays `/admin/events`.

## Admin surfaces

- `/admin/events`, `/admin/events/[eventId]`, `/admin/events/categories`, `/admin/events/venues`, `/admin/events/parties`, `/admin/events/tiers`, `/admin/events/registrants`, `/admin/events/check-in`, `/admin/events/settings`
- ACL area `events` (`admin.events`)
- Dashboard widget `events.upcoming`
- Public: `/[locale]/events`, `/[locale]/events/[slug]`, `/[locale]/events/[slug]/registration`, `/[locale]/events/ticket/[registrationId]`; account host page `account-events`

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
- Manager write ACL (assignments filter list today; writes still need `admin.events`)
- Helper vs manager capability split

### Boundary

Slot kinds are choosable: **Ticket type**, **Booking type**, **Faction**, plus names an admin adds. That chooser is decided and not built. Code today is only `general | faction`. Milsim sheets, association membership, and TEÁOR stay Hero data. Do not add those columns to `sf_events_*` or turn event categories into them. Do not build the chooser ahead of the commercial order in [architecture-current](../../../docs/project-context/docs/architecture-current.md).

### Deferred by design

- Live RRULE evaluation / infinite background generate; per-date price overrides; group edit scopes (this / following / all) on the edit toolbar
- AI “Draft description” (`LlmProvider`)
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

History: `0004` venues/events → `0010` listed + access password hash (`0008` reg window, `0009` people/parties); `0011` venue `description` + `gallery_media_ids`. Run: `npm run db:migrate` (or `db:core:push`).

## Tests

`src/modules/events/registration-form-resolve.test.ts`, `registration-status.test.ts`, `abandoned-checkout-rules.test.ts`, `price-rules.test.ts`, `host.test.ts`, `publish-social-activity.test.ts`, `seed-map-room-rows.test.ts`, `boot.test.ts` (all in `test:unit`)