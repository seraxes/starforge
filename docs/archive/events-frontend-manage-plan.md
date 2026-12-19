---
kind: plan
last_verified: 2026-12-19
---
# Events frontend management, create form, organizer media, AI draft

Organizers today reach Events through `/admin/events` when they hold ACL `admin.events` or subscription `events.manage`. Assigned managers still need that admin grant to write. Members have `MemberMediaPicker` uploads, not a folder library. `LlmProvider` is still paper. Venues are staff-only. Registrants live on `/admin/events/registrants`. This plan puts organizer work on the public site, keeps staff Edit under `/admin`, and follows the Event Bookings frontend field order with a simpler default and collapsed extra sections.

[architecture-current](./architecture-current.md) wins. This file does not move the ASN 1.0 queue. One slice is one chat. The chat ends when that slice’s checks pass.

Staff Edit stays under `/admin` ([2026-11-27-admin-stays-admin](./decisions/2026-11-27-admin-stays-admin.md)). Public color stays on skin tokens. Media stays one library. Forms stay the registration schema. Payments stay checkout. Profiles stay identity. Subscriptions stay paid plans and entitlements.

## Already standing

| Topic | Standing |
| --- | --- |
| Admin Events | List Add+ → `/admin/events/[id]` card mosaic. Sections today: Basics, Listing, Description, Gallery, Schedule, Recurring, Pricing, Registration copy, Self-service cancel, Visibility, Payments, People. |
| Who may write | App admin, or ACL `admin.events`. Subscription `events.manage` opens `/admin/events` and scopes writes to assigned events (or merchant). `managerUserIds` / `helperUserIds` filter the list. Writes still need the admin grant. Known gap on the Events README. |
| Event owner | No `organizerUserId` on `sf_events`. Create for a subscription organizer appends that user to `managerUserIds` and sets `merchantUserId` when empty. Public “Organizers” are party profiles, not ACL. |
| Attendee account | `/[locale]/account/events` lists the member’s registrations. It is not an organizer desk. |
| Venues | `sf_venues`: name, address, description, geo, cover, gallery, ACL. No kind, no `ownerUserId`. Create / edit is staff manage (`requireEventsStaffAdmin`). Organizers pick from the site venue list. |
| Registrants | Admin list at `/admin/events/registrants`. Search users by name or email. Edit status, tier, guests, notes. Check-in is a separate admin page. Public event detail has no registrant desk. |
| Ticket quote | `quoteTierMajor`: group price, else `events.member` price, else public price, then type modifier and event time / sold rules. Payments coupons apply at checkout, not inside the quote. |
| Categories | Editorial event categories with slug and hub filter. These are the event types on this plan. Slot-kind chooser stays later. |
| Media | One store. Admin `/admin/media` has the folder tree, Decode to WebP, and Resize. Member uploads always decode and resize; no folder UI; `sf_media_owners` scopes reuse. Folder create is `requireMediaAdmin`. |
| AI | [events-manager-plan](./events-manager-plan.md) already chose optional `LlmProvider` + Draft description. Port is not in the tree. Events README lists AI draft as deferred. |
| Event Bookings reference | Frontend Submit Event + Manage Events. Default layout is the long admin form. Simple layout is the short form. Locations can be added from the form. Frontend registrants management exists as its own menu; this plan puts that desk on the event page. |
| Membership book | No visit ledger, organizer loyalty rules, or level badges. Player premium is a Subscriptions plan (`events.member`). Phase 5 membership cards stay parked on Subscriptions. |

## Roles

One decide function owns event write. Staff bypass stays additive.

| Actor | Who | May |
| --- | --- | --- |
| Staff | Developer, app admin, or `admin.events` edit | Create, edit, publish, delete any event. Manage any field or avenue. Admin routes stay `/admin/events…`. |
| Organizer | Member with subscription `events.manage` | Create events. Edit, publish, and manage **own** events (`organizerUserId`). Add and manage own fields and avenues. Assign event managers. Open own media library. Create membership books. Manage registrants on the event page. Ordinary event work stays on the public routes. |
| Event manager | User the organizer assigns to the standing team | Edit and manage every event of that organizer. Manage registrants on those event pages. Search a username and edit that user’s registration. Same event write surface as the organizer, except assigning other managers, transferring ownership, creating fields / avenues, and creating membership books. |
| Attendee | Signed-in member | Register, My events, ticket. See own membership-book progress and badges. No create. |

Persist:

- Add `organizerUserId` on `sf_events`. Create from the public form sets it to the signed-in organizer. Staff create may set it. Existing rows backfill from the first `managerUserIds` entry, else empty (staff-owned).
- Add standing team table `sf_event_organizer_managers` (`organizerUserId`, `managerUserId`). One assignment covers every event of that organizer. Organizers assign managers on the manage desk, not on each event.
- Keep `managerUserIds` in schema for staff and for backfill. Public organizer UI does not assign per-event managers. Existing `managerUserIds` backfill onto the standing team of that event’s organizer when `organizerUserId` is set.
- An assigned standing-team manager may write those events without `admin.events`.
- `helperUserIds` stay in schema. Public UI does not add a second helper list.
- Organizer parties stay public-facing names on the event page. They do not grant write.

Decide order for `viewerMayEditEvent`:

1. Staff (`isAppAdmin` or `admin.events` edit) → allow.
2. Viewer is `organizerUserId` → allow.
3. Viewer is on the organizer’s standing team (`sf_event_organizer_managers` for that event’s `organizerUserId`) → allow.
4. Else deny.

Create event: staff, or a member with `events.manage`. A manager who does not hold `events.manage` creates nothing.

`viewerMayManageVenue`: staff, or venue `ownerUserId` equals the viewer. Managers pick the organizer’s fields and avenues on an event. They do not add or edit those places.

Public routes use the public session. They do not call `requireAdminArea`. Admin actions keep `requireEventsAdmin` and the staff path. Shared store writes take the decide result.

Public URLs (locale-prefixed):

| Surface | Path |
| --- | --- |
| Manage list | `/account/events/manage` |
| Create | `/account/events/new` |
| Edit | `/account/events/manage/[eventId]` |
| Team (assign managers) | `/account/events/manage/team` |
| Own fields and avenues | `/account/events/venues` |
| Add field or avenue | `/account/events/venues/new` |
| Edit own field or avenue | `/account/events/venues/[venueId]` |
| Membership books | `/account/events/books` |
| Organizer media | `/account/media` |
| Attendee signups | `/account/events` (unchanged) |
| Public event + registrant desk | `/events/[slug]` (desk only when `viewerMayEditEvent`) |

Staff list title and Edit stay `/admin/events/[id]`. After a public save, stay on the public path.

## Create: one page, not a wizard

Event create needs title, dates, and place on one screen. A Social-style step wizard would hide the schedule. Use **one create page**. Extra options sit in collapsed sections. Edit reuses the same page with those sections filled.

Follow Event Bookings field order, then group it:

**Always open (basic)**

| Field | Required | Notes |
| --- | --- | --- |
| Title | yes | Slug generated when empty. |
| Category | yes when the site has published categories | Sole category auto-selected. Category is the event type. |
| Starts / ends / timezone | starts yes | Same datetime controls as admin. |
| Field or avenue | no | Pick a published site venue, or one of the organizer’s fields / avenues. Organizer may add a field or avenue from this form (slice 4). |
| Cover | no | Organizer media picker. |
| Description | no | Rich editor. Draft description button when AI is on (slice 6). |
| Capacity | no | Empty = unlimited. |
| Price | no | Empty / 0 = free. Currency stays site default unless Pricing is opened. |

**Collapsed until opened**

| Section | Contents |
| --- | --- |
| More listing | Status, listed, featured (staff only on featured), access password, who can see. |
| Registration | Opens / closes, waitlist, require approval, registration form override, signup note, terms URL. |
| Tickets and pricing | Ticket types, time bands, sold rule, member / group prices. |
| Recurring | Same finite series expand as admin create. |
| Gallery | Extra images from the organizer library. |
| Self-service | Cancel, Switch-to, refund request flag. |
| People | Public organizer parties. Manager assignment lives on the team desk. |
| Payments | Merchant collect. Hidden when the organizer has no collect capability. |

Save draft and Publish sit at the bottom of the page. A new organizer event starts as `draft` until Publish. An organizer with `events.manage` may publish own events. Staff may publish any event.

Admin mosaic stays the staff editor. Public form reuses the same field components and server writes. Public chrome uses Events pack CSS and skin tokens. Do not mount the admin page on the public route.

Manage list columns: title, date, venue, registrants, status, Edit. New event goes to `/account/events/new`. Staff who also organize may use either surface; admin Edit still opens admin.

## Fields and avenues

Events owns places. Field and avenue are venue kinds on `sf_venues`, not a second location pack. Maps still owns the pin.

| Rule | Choice |
| --- | --- |
| Kind | Additive `kind` on `sf_venues`: `venue` (today’s site rows), `field`, `avenue`. Existing rows stay `venue`. |
| Owner | Additive `ownerUserId`. Empty = site venue. Organizer create sets the signed-in organizer. |
| Add | Organizer adds a field or an avenue: name, kind, address, description, cover, gallery, map pin. Same fields as admin venues, public chrome. |
| Manage own | `/account/events/venues` lists that organizer’s fields and avenues. Edit and delete own rows. Delete refused while an event still uses the place, or offer reassign — refuse is the default. |
| Picker | Event form lists published site venues plus the organizer’s fields and avenues. A manager editing that organizer’s event sees the same picker. |
| Staff | `/admin/events/venues` still lists every venue. Staff may set kind and owner. |
| Maps | Pin and geocode stay on the Maps door. |

Public labels: Field, Avenue. Admin may keep the Venues nav label and show kind on the row.

## Registrants on the event page

Organizer and standing-team manager manage registrants on the public event page `/events/[slug]`. The desk is hidden for everyone else. Staff may use the same desk or `/admin/events/registrants`. Admin registrants stay under `/admin`.

| Action | Choice |
| --- | --- |
| List | Registrants for **this** event: name, username, ticket type, guests, status, check-in. |
| Search | Username (Profiles `handle`), plus name and email. Resolve identity through `@/modules/profiles/api.server` (`searchPublicPersonas` / `getPersonaByHandle`). Do not copy handles onto registration rows. |
| Edit | Open that user’s registration: status, ticket type, guests, attendance, notes. Same store writes as admin `updateEventRegistration`. |
| Add | Search username, pick the member, add a registration on this event. |
| Approve / cancel | Same status set as admin. Paid-seat refunds stay Payments. |
| Check-in | Mark checked in from the same desk. Door QR page stays for staff premium later. |
| Gate | `viewerMayEditEvent`. A stranger sees the public event only. RateLimiter on writes. |

Search finds the member, then the registration on this event. If that member has no row, the desk offers Add. Edit never opens another event’s registration from this page.

## Membership book

A membership book is an organizer loyalty ledger: visit and game counts, discount rules, and level badges. Events owns the book because counts come from event registrations and check-in, and the discount applies in `quoteTierMajor`. Subscriptions still owns paid plans and `events.member`. Payments still owns coupons and checkout. Do not add a second plan catalog.

| Record | Owner table (Events) | Notes |
| --- | --- | --- |
| Book | `sf_event_membership_books` | `organizerUserId`, title, published. One organizer may have several books. |
| Rule | `sf_event_membership_rules` | Belongs to a book. Kind + scope + amount or percent. |
| Level | `sf_event_membership_levels` | Threshold + badge title + optional Media badge image. |
| Progress | counted from Events rows | Games and visits are not a second attendance store. |
| Award | `sf_event_membership_awards` | `userId`, book id, level id, awarded at. |

**Count rules (recommended):** a **game** is a checked-in registration on a matching event. A **visit** is a checked-in registration at a matching field or avenue. Cancelled and no-show rows do not count. Registration without check-in does not count.

**Rule kinds**

| Kind | Scope | Discount |
| --- | --- | --- |
| All events | Every event of this organizer | Amount or percent off the quoted ticket. |
| Event types | Chosen event categories | Same. |
| Chosen fields | Events whose venue is one of the chosen fields | Same. |
| Chosen avenues | Events whose venue is one of the chosen avenues | Same. |
| Game count | After N counted games on this book’s scope | Incremental: each band is a count threshold plus amount or percent. Highest matching band wins. |
| Avenue visits | After N counted visits to chosen avenues | Same incremental bands. |

Percent is of the price in effect after group / member / public base and event time / sold rules. Amount subtracts major units. Quote floor is 0. One book discount applies: the best matching rule for that buyer and event. Books do not stack with each other. Payments coupons still apply later at checkout.

Organizer creates the book, adds rules, sets levels, publishes. Manager sees a member’s level and badge on the registrant desk. Manager does not edit book rules.

**Badges:** each level has a title and optional badge image from the organizer media library. When progress crosses the threshold, Events writes the award. The member sees earned badges on the book page and may show them on the public profile later through Profiles — Profiles does not store the award. Badge images stay Media ids.

Public member view: `/account/events/books` lists books the member has progress on. Organizer manage uses the same path with create / edit for own books.

Checkout calls `quoteTierMajor` with the buyer’s book discount resolved server-side. Never trust a client total.

## Organizer media library

Media remains the owner. Organizers get a public library of **their** files, not `/admin/media` and not a second store.

| Rule | Choice |
| --- | --- |
| Scope | Files recorded on `sf_media_owners` for that organizer. Staff library still sees the site tree. |
| Pipeline | Decode to WebP and Resize stay **on**. Organizer UI never shows those toggles. Same as member uploads today. |
| Folders | Organizer may add, rename, and delete **own** directories, same nested-folder idea as admin. Site folders stay staff-owned. |
| Persist | Additive `ownerUserId` on `sf_media_categories` (empty = site folder). Organizer folder slugs stay unique inside that owner. Object keys stay on the MediaStorage path. |
| Picker | Event cover / gallery, field / avenue images, and badge images open this library (upload, pick, folders). `memberOwnsMedia` still gates a stored id. A standing-team manager editing an organizer event may pick from **that organizer’s** library and upload into it. Folder create stays with the organizer. |
| Caps | Keep member upload size, mime, and hourly RateLimiter. Raise later only with a decision. |
| Route | `/account/media`. Events manage nav links there. Admin Media stays `/admin/media`. |

Do not give organizers Media Settings, S3 tools, or other members’ files. App admin may open any organizer library through staff bypass on the public route or stay in `/admin/media`.

## AI description draft

Use the existing Events plan. Add Core `LlmProvider` only when this slice ships, because Events is the consumer.

| Piece | Choice |
| --- | --- |
| Port | `complete({ system, prompt, maxTokens })` in Core. Console adapter in dev. First real adapter when keys exist. Secrets in env only. |
| Trigger | **Draft description** on the Description section, public create/edit and admin edit. Never auto-run. Never auto-publish. |
| Prompt | Title, category, venue name/address, start/end, capacity, short organizer notes. No database dump. |
| Insert | Lands in the editor. If description already has text, confirm replace. Organizer keeps authorship. |
| Policy | Events setting `aiDraftEnabled`. Off or missing key → hide the button. Events stay usable. |
| Safety | RateLimiter per user. Soft-fail with a short error. No PII beyond fields the editor already typed. |

AI is slice 6. Frontend create ships without it.

## Out of scope

- Moving ASN 1.0 Active work.
- Slot-kind chooser, milsim sheets, association membership, TEÁOR, field-safety.
- Live RRULE / group edit across a series.
- A second media library, form builder, checkout, profile store, or subscription catalog.
- Organizer access to Events settings, the site category catalog, or parties admin.
- Helper vs manager capability split (README later item).
- GPS / beacon check-in.
- Subscriptions phase 5 membership cards / QR (parked on that pack).
- Site-wide staff loyalty books (later; this plan is organizer books).

## Slices

| Slice | Ships | Done when |
| --- | --- | --- |
| 1 | `organizerUserId`, standing manager table, `viewerMayEditEvent`, manager write without `admin.events`. Create grant stays `events.manage`. | Success + failure tests for staff / organizer / standing-team manager / stranger. Admin writes still pass. |
| 2 | Public manage list + create/edit routes, shared fields, basic section only | Organizer creates a draft and edits own event on the public URL. Staff Edit still `/admin/events/[id]`. Stranger refused. |
| 3 | Collapsed sections (registration, tickets, recurring, gallery, visibility, people, payments) | Opening a section saves those fields. Closed sections keep stored values. |
| 4 | Field and avenue kinds, `ownerUserId`, public add/manage own places, event picker | Organizer adds a field and an avenue and binds one to an event. Manager can pick them and cannot edit them. Site venue list stays readable. Delete refused while an event uses the place. |
| 5 | `/account/media` folder library, pipeline forced on, event picker uses it | Organizer adds a folder and uploads. Manager uploads and picks; folder create refused. Decode/resize toggles absent. Another member’s file refused. |
| 6 | `LlmProvider` + Draft description | Button hidden when off. Draft inserts only after confirm when text exists. Rate limit refuses a burst. |
| 7 | Registrant desk on `/events/[slug]`: list, username search, edit registration, add, check-in | Organizer and manager search a username and save that registration. Stranger sees no desk. Admin registrants stay under `/admin`. |
| 8 | Membership books, rules, quote discount | Organizer publishes a book with amount / percent, category, field, avenue, game-count, and avenue-visit rules. Checkout quote uses the best matching rule. A stranger’s book does not change another organizer’s price. |
| 9 | Level badges | Crossing a threshold writes one award and shows the badge. A second check-in at the same level does not duplicate the award. |

## Accepted for this plan

1. Organizer create grant stays subscription `events.manage`. Ordinary event work moves to the public routes.
2. Event managers are a standing team. One assignment covers every event of that organizer.
3. An organizer with `events.manage` may publish own events.
4. A manager may pick and upload in the organizer library. Folder create stays with the organizer.
5. Field and avenue are Events venue kinds. Organizers add and manage their own. Managers pick them on events.
6. Registrants are managed on the public event page. Organizer and manager search by username and edit that user’s registration.
7. Membership books live in Events. Discounts apply in `quoteTierMajor`. Badges award from book levels. Subscriptions and Payments keep their current jobs.

## Related

- [events-manager-plan](./events-manager-plan.md)
- [architecture-current](./architecture-current.md)
- Events README `src/modules/events/README.md`
- Media README `src/modules/media/README.md`
- Subscriptions README `src/modules/subscriptions/README.md`
- [2026-11-27-admin-stays-admin](./decisions/2026-11-27-admin-stays-admin.md)
