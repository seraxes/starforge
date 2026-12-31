---
kind: plan
last_verified: 2026-12-30
---
# Company pack — plan (logistics preset: onboarding, fleet, support, resources, documents, inspection)

**Status:** Ownership accepted ([2026-12-03-company-pack-ownership](./decisions/2026-12-03-company-pack-ownership.md)). Onboarding continues now, beside Social polish. Social polish continues. PrimeOne is likely to go live first. Onboarding and these packs overlap little with Airsoft Nexus. Fleet, Support, and Resources follow the PrimeOne waves. Inspection I4 is in tree (`defaultEnabled: false`); I5 is not started. InspecTra may continue Inspection earlier. This plan adds three packs (`product:support`, `product:resources`, `product:inspection`), narrows Fleet, and replaces Warehouse.
**Placement:** The "pack" is a preset over advanced modules. It is not a module and has no tables.
**Checked against:** [architecture-current](./architecture-current.md) and [platform-module-layers](./platform-module-layers.md) from the 2026-12-03 pack. Where this plan disagrees with the live map, the live map wins until a decision here is accepted.
**Family index:** [primeone-pack-plans](./primeone-pack-plans.md). **Principle:** Never rebuild an existing module's job ([modular-core](../principles/modular-core.md), [sf-module-ownership](../../../.cursor/rules/sf-module-ownership.mdc)).
**Read first:** [onboarding-pack-plan](./onboarding-pack-plan.md), [fleet-pack-plan](./fleet-pack-plan.md), [documents-pack-plan](./documents-pack-plan.md), [onboarding-remaining-plan](./onboarding-remaining-plan.md).

## Goal

A courier or logistics company runs its people and vehicles from one Starforge site, with the least software it can get away with. A driver applies, is onboarded, signs a contract, gets a car and equipment, books days, reports problems, and leaves cleanly. Staff see what needs attention today on one page and act in at most three taps.

First user is PrimeOne. Every PrimeOne word (3tour/4tour/express, Clearquote, home-run, Hungarian status names) is a seeded catalog row or a setting, never code. A second courier company turns the same modules on and edits the catalogs.

## What already covers what

| Need | Pack | Standing |
| --- | --- | --- |
| People in: application, steps, events, training | `product:onboarding` | In tree, slices 1–12. 13–25 open |
| Contracts, signing, handover files | `product:documents` | In tree, slices 1–6 (company contract done; no DocuSign) |
| Cars, stations, shifts, leave, rentals | `product:fleet` | Parked. Spec exists |
| Problems, requests, faults, damage, delays | **`product:support`** | S6 public door + shift-change in tree (`defaultEnabled: false`). `sf_support_kinds` + `sf_support_tickets` + `sf_support_entries`. Answers stay in Forms. Door `openTicket` / `listTicketsForSubject` / `listOpenTicketsForUser` / `getHomeSummary` live. Drop accept → Fleet cancel; handoff accept → Fleet reassign; reject leaves the shift. `optionalRequires`: Fleet. Service-issue comparer in tree; writes nothing. Nothing imported. Damage comparer in tree; writes nothing. Nothing imported. Work-report comparer in tree; writes nothing. Nothing imported. Item-request comparer in tree (`reconcileItemRequest`); writes nothing. Nothing imported. Delay-report comparer in tree (`reconcileDelayReport`); writes nothing. Nothing imported. S7 import gate in tree; service-issue import writes closed `vehicle_fault` tickets. Plan: [support-s7-plan](./support-s7-plan.md) |
| Things given to people: phones, keys, cards, workwear | **`product:resources`** | **R3 in tree** (`defaultEnabled: false`). Handover protocol through Documents; Documents off still issues. R4 not started. Replaces warehouse (not scaffolded) |
| Checklists and inspection runs | **`product:inspection`** | **I4 in tree** (`defaultEnabled: false`). Templates, items, and runs (`sf_inspection_templates`, `sf_inspection_items`, `sf_inspection_runs`, `sf_inspection_results`). Door `listRunsForSubject` / `getHomeSummary` live. I5 not started. Shared with InspecTra. Fleet does not own this |
| Money lines | `product:ledger` | Later. Unchanged |
| Home, Coming up, Leaving | Pages | Company home and Leaving in tree (`/admin/company`, `/admin/company/leaving`; both store nothing). Imports not started |

Support, Resources, and Inspection are the three gaps. Everything else is the existing family with Fleet unparked and slimmed. Inspection is also the base of the InspecTra site, so it is not a Fleet slice.

## The easy-to-use test

A pack is not done until it passes this.

| Who | Task | Limit |
| --- | --- | --- |
| Driver | Report a fault, a delay, or ask for workwear | Three taps from the driver home, one short form |
| Driver | See the status and the answer | One list: "My requests" |
| Driver | See what they hold (phone, keys, vest) | One list: "My items" |
| Dispatcher | Handle a new ticket | Three actions: assign, reply, close |
| Manager | Know what needs attention | One page: Company home |
| Manager | Offboard a driver | One page: Leaving. It lists what is still open, and stores nothing |

Not allowed in v1: a workflow builder, automation rules, custom statuses per ticket, a report builder.

## Module map and how packs talk

No hard `requires` between domain packs. Every cross-pack edge is `optionalRequires` plus a public door (`loadModuleDoor`), added only after the other pack's manifest exists (unknown optional ids fail `modules:generate`).

| Caller | Door it calls | Why | Off means |
| --- | --- | --- | --- |
| Fleet vehicle page | `support-api` `listTicketsForSubject`, `openTicket` | Faults and damage on this car | Section hidden |
| Fleet vehicle page | `inspection-api` `listRunsForSubject` | Checklist runs on this car | Section hidden |
| Onboarding person card | `support-api` list for the user; `resources-api` `listHeldBy` | Open tickets and held items on the person | Sections hidden |
| Resources | `documents-api-server` `renderDocumentTemplate` | Handover protocol, subject `user` | Handover is a plain assign |
| Resources | Support (ticket id stored as plain text) | Link a workwear request to the handover | No link |
| Company home | every pack's `getHomeSummary` | Counts and links | That pack's tiles absent |

Subjects reuse Documents' pattern: `subjectKind` + `subjectId` as plain text, no foreign keys to other packs. Kinds: `user`, `fleet_vehicle`, `fleet_shift`, `resource`, plus whatever subject kind an InspecTra template declares. Documents' own subject list does not change. Scan stays the pixel reader. Inspection does not read cards.

## product:support

**Placement:** Advanced module. `layer: advanced`, `defaultEnabled: false`. Hard `requires`: Forms, Media, Email Manager. `optionalRequires`: Fleet. Later: Onboarding, Resources.

**Id and relation to the parked slot:** Decided 2026-12-03: this pack takes the id `product:support`, the slot the live map lists as parked and TBD. There is one ticket engine. The requester is any Core user and the thread model does not know what a driver is, so a customer-facing use can come later without a second pack. The driver-facing UI label is "Requests", not "Support".

**Job:** One inbox for everything that goes wrong or needs a decision. It owns the thread, the status, and the assignee. It does not own the subject. A fault ticket does not change the car. Follow-up is a staff action in the owning pack, reached by a deep link on the ticket.

### Owns / consumes

| Owns | Consumes |
| --- | --- |
| Ticket kind catalog (key, label, who may open, due hours, status labels, mail templates, Forms definition id) | **forms**: the fields of each kind. Forms already ships a ticket intake preset (intake only, no thread). Answers stay in Forms. Support stores definition id and submission id |
| Ticket (requester, subject, status, assignee, priority, due, resolution) | **media**: attachments as Media ids |
| Thread entries: public reply, internal note, status change, assignment | **email-manager**: `emitEmailTrigger` for received, answered, closed. Never `getMailer()` |
| "My requests" for the requester, staff inbox, delay desk | **Core RealtimePort**: new ticket pushed to the staff inbox (S5). No dependency on the parked Notifications module. An in-app bell can consume it later |
| `getHomeSummary` for Company home | **Core ACL**: `admin.support` (view / edit / manage). App admin bypasses (`sf-staff-bypass`) |

### Shape (decision level, no tables yet)

| Concept | Fields |
| --- | --- |
| Kind | key, label, enabled, Forms definition id, who may open (`driver` / `staff` / `both`), due hours, label for each of the five statuses, Email Manager template ids |
| Ticket | id, kind key, requester user id, opened-by user id, subject kind + id + label snapshot, title, Forms submission id, status, assignee user id or empty, priority (`normal` / `urgent`), due at, resolved at, resolution note |
| Entry | ticket id, author, type (`reply` / `note` / `status` / `assign`), body, Media ids, time |

Tables: `sf_support_kinds`, `sf_support_tickets`, `sf_support_entries` in tree (S4). Plain text ids. No foreign keys to other packs.

**Statuses are fixed:** `new`, `in_progress`, `waiting`, `done`, `rejected`. A kind relabels them. Workwear shows `new` as "Requested", `in_progress` as "Ordered", and `done` as "Handed over". A delay report shows `new` as "Submitted", `in_progress` as "Forwarded", and `done` as "Accepted". Nobody builds custom statuses.

### Seed kinds (PrimeOne)

| Kind | Replaces (live) | Fields (in a Forms definition) | Opened by |
| --- | --- | --- | --- |
| Vehicle fault | Fleet service issues | Vehicle, type (`missing_phone`, `faulty_phone`, `missing_fuel_card`, `check_engine`, `accident`, `other`, `washer_fluid`, `wiper`, `tire_wear`, `adblue`, `supply_other`), note, up to 8 photos | Driver, staff |
| Damage | Fleet damages | Vehicle, shift, date, amount, report and photo files | Staff, driver |
| Work problem | Fleet work reports ("company obstacle") | Note, photos. No vehicle | Driver |
| Delay report | Késésbejelentő | Depot, cargo id, customer, minutes 1–1440, reason. No pay field | Driver |
| Shift change | Kérelmek: drop or handoff | Shift, kind `drop` or `handoff`, target driver, reason | Driver |
| Workwear request | Kérelmek: clothing and equipment | Category `clothing` or `equipment`, item, size, quantity | Driver |
| General question | none | Note | Driver |

A delay report is decided: `done` means the report was accepted, `rejected` means it stands. Calculating a bonus stays outside Tickets (Ledger, later).

The delay desk is tabbed: submitted, forwarded, accepted, rejected, and all. `waiting` is not a delay tab. A status write stays on the desk. The confirmation is the same sentence a redirect would show. The reply carries the report id, the five counts, and a poll revision so the next poll sees the write. A report that no longer matches the open tab leaves it, and that card page is rebuilt. A report that stays is replaced in place. The open log and its pager refresh with the same reply. If the current page would be empty, the page number clamps, and the address bar follows the desk URL for the clamped card page and log page. The driver can withdraw a workwear ticket while it is still Requested. One open shift-change ticket per shift. The driver can open one only for an occupying shift inside Fleet’s 14-day cancel lock. The handoff target is bookable and free that day. Fleet off refuses a shift-change open and writes nothing.

### Rules that must survive

- The requester sees their own tickets and public replies only. Internal notes are never shown to them.
- `rejected` requires a reason. `done` may carry a note.
- Only staff reopen a closed ticket.
- A ticket does not write another pack’s tables. Resolving a fault does not change the vehicle status. Accepting a drop calls Fleet `cancel`. Accepting a handoff calls Fleet `reassign`. Rejecting that ticket leaves the shift.
- Due at is created at plus the kind's due hours. Overdue means not done and past due. It shows as a chip. It does not escalate or reassign.
- Staff may open a ticket for a person. The person is the requester, the staff member is recorded as the opener.
- Deactivating a kind keeps it on existing tickets and hides it from new ones. Deleting a kind that any ticket uses is refused.
- The subject label is a snapshot taken when the ticket opens.
- Pack off or authz failure returns `{ ok: false, reason: 'disabled' }` and writes nothing.

### Public door

`@/modules/support/api` and `api.server`. Door ids `support-api`, `support-api-server`. Exports: `runSupportDoor`, `openTicket`, `listTicketsForSubject`, `listOpenTicketsForUser`, `getHomeSummary`. Private `store`, `schema`, `actions` stay inside the pack.

### Surfaces and ACL

| Surface | Path / key |
| --- | --- |
| Staff inbox | `/admin/support`. Filters: mine, unassigned, kind, status, overdue. Row actions: assign, reply, close |
| Kind catalog | `/admin/support/kinds`. Forms definition opens in the Forms popup, the same way Onboarding does it |
| My requests | `/account/requests`. Open a request, see status and replies |
| ACL area | `support` → `admin.support` |

### Slices (one chat each)

| # | Slice | Done when |
| --- | --- | --- |
| S1 | Scaffold. Manifest, empty door, README Owns/Consumes, registry generate. No tables. **In tree** (`defaultEnabled: false`) | `check:atomic` passes |
| S2 | Kind catalog and schema. Seed the PrimeOne kinds, only for missing keys. **In tree** (`sf_support_kinds`, `/admin/support/kinds`). No import | Re-seed creates no duplicates. Empty label refused. Delete of a used kind refused |
| S3 | Open a ticket and My requests. Fields come from the kind's Forms definition. Answers stay in Forms. **In tree** (`sf_support_tickets`, `/account/requests`). Public door `openTicket` still `not_ready` | A driver sees only their own. A kind that is staff-only refuses a driver |
| S4 | Staff inbox: assign, reply, internal note, status, reject reason. Entry log. Delay desk updates in place. **In tree** (`sf_support_entries`, `/admin/support`, `/admin/support/delay`). Fleet not called | A note is hidden from the requester. Reject with no reason is refused. A delay status write returns the confirmation sentence, the five tab counts, and a new poll revision. A card that leaves the tab rebuilds that page. A card that stays is replaced. The open log and its pager refresh. An empty page clamps, and the address bar follows |
| S5 | Mail and live. Starters for received, answered, closed. Realtime push to the inbox. Due and overdue chip. **In tree**. Failed publish does not roll back the ticket | Publish failure is logged and does not roll back the ticket. Realtime off still loads on navigation |
| S6 | Door: `openTicket`, `listTicketsForSubject`, `getHomeSummary`. Accepting a drop calls Fleet `cancel`. Accepting a handoff calls Fleet `reassign`. One open request per occupying shift inside the 14-day lock. **In tree** (`defaultEnabled: false`). S7 import gate in tree; service-issue import in tree | Unknown subject kind refused. Pack off returns `disabled` and writes nothing. Reject leaves the shift. Fleet off refuses a shift-change open |
| S7 | Import of live rows (service issues, damages, work reports, item requests, delay reports) as closed tickets. Service-issue comparer in tree (`reconcileServiceIssue`); writes nothing. **Service-issue import in tree:** after a real export and a passing reconcile, rows import as closed `vehicle_fault` tickets; a replay does not insert a second ticket. Damage comparer in tree (`reconcileDamage`); writes nothing. Nothing imported. Work-report comparer in tree (`reconcileWorkReport`); writes nothing. Nothing imported. Item-request comparer in tree (`reconcileItemRequest`); writes nothing. Nothing imported. Delay-report comparer in tree (`reconcileDelayReport`); writes nothing. Nothing imported. **Import gate in tree.** Import and write for a type are refused while that type’s reconcile has not passed. Plan: [support-s7-plan](./support-s7-plan.md). | Each type reconciles on its own export before any import. Do not invent a Joomla column map. Do not import until a real export exists and that type’s reconcile passes |

Admin chrome is open, beside these slices. Inbox, delay desk, kinds, and the ticket page match Events, Layouts, and Page Settings. Requests (`/account/requests`) takes color from the active skin. No second admin skin.

## product:resources

**Placement:** Advanced module. `layer: advanced`, `defaultEnabled: false`. Hard `requires`: Media. `optionalRequires`: Fleet (station read only for the depot list), Documents (handover protocol). Later: Support. Does not require Onboarding.

**Job:** Who holds what. It replaces the later `product:warehouse` plan with a smaller scope: assignment and simple counts. It does not do purchasing, SKUs with prices, or supplier data. **Warehouse was not scaffolded.**

### Owns / consumes

| Owns | Consumes |
| --- | --- |
| Resource types, individual items, counted stock, the movement log | **Core users** (a person is a holder) |
| `listHeldBy` for the person card, `getHomeSummary` | **media**: photos and receipts as Media ids |
| Hand-over and return actions | **documents** (optional): handover protocol on subject `user` |
| | **Core ACL**: `admin.resources` |

### Shape

| Concept | Fields |
| --- | --- |
| Type | key, label, tracking (`individual` / `counted`), enabled, handover document required (yes / no), size options for counted types |
| Item (individual) | type, label (for example "Scanner 14"), note, status (`in_stock` / `assigned` / `lost` / `retired`), holder kind (`user` / `vehicle` / `depot`) and id |
| Stock (counted) | type, size, depot key, quantity |
| Movement (append-only) | item or type + size, kind (`issue` / `return` / `receive` / `adjust` / `lost`), quantity, holder, actor, time, document link id and ticket id (plain text, optional) |

Tables in tree (R3): `sf_resources_types`, `sf_resources_items`, `sf_resources_depots`, `sf_resources_movements` (with `media_id`). Later: `sf_resources_stock` (R4).

### Rules that must survive

- An individual item has at most one holder. Moving it to someone else is a return plus an issue, and writes two movements.
- Counted stock cannot go below zero. The issue is refused.
- A lost item keeps its last holder for the record and shows as "lost while held by".
- Return never requires a document. Issue requires one only when the type says so.
- **No secrets.** Do not store PIN codes, full card numbers, or passwords. Store a label and the last four digits. If operations later needs PINs, that is a separate view with an audit log and encrypted storage, not a field on the item.
- Car phone and fuel card stay plain fields on the Fleet vehicle in the first build, for parity and an easy import. Resources can take them over later with holder kind `vehicle`.
- Pack off or authz failure returns `disabled` and writes nothing.

### Surfaces and ACL

| Surface | Path / key |
| --- | --- |
| Items and stock | `/admin/resources`. Filters: type, holder, depot, status |
| Hand over / return | On an item, and on the Onboarding person card (through the door) |
| My items | `/account/items`. Read-only list for the driver |
| ACL area | `resources` → `admin.resources` |

### Slices (one chat each)

| # | Slice | Done when |
| --- | --- | --- |
| R1 | Scaffold, types, items, depots as a key list (Fleet owns stations when it exists) | **Done in tree.** Empty label refused. Duplicate type key refused. Delete refused when items use the type. New item in_stock with empty holder. Fleet on → published stations; Fleet off → depot keys. Pack off → disabled. Warehouse not scaffolded |
| R2 | Issue and return to a person. Movement log. `listHeldBy`. "My items" | **Done in tree.** A second issue of a held item is refused. A return clears the holder. Transfer writes return+issue (or neither). Lost keeps the holder. Counted / vehicle / depot refused. Documents not called; document link id empty. `/account/items` read-only |
| R3 | Handover protocol through Documents. The caller passes the merge values (person, items) | **Done in tree.** Documents off still allows the issue (empty media id and link id). Successful render stores `media_id` and `document_link_id` on the issue movement. Render error → no movement; holder unchanged. Return / lost do not call Documents. Transfer renders for the issue half only. R4 not started |
| R4 | Counted stock: receive, issue, adjust, low-stock chip. Workwear ticket gets a "hand over" deep link | Issue below zero refused. Stock equals the sum of movements |
| R5 | `getHomeSummary`. Person-card section "holds N items" | Leaving a driver with held items shows on the Leaving page |

## product:inspection

**Placement:** Advanced module. `layer: advanced`, `defaultEnabled: false`. Hard `requires`: Media. `optionalRequires` (later): Documents, Support, Scan. Does not require Fleet, Onboarding, or Forms.

**Id:** `product:inspection`. InspecTra is the quality-management site that turns this module on. It is not the module id, and it is not a Hero fork of the checklist. PrimeOne uses the same pack for a vehicle checklist. A second site seeds different templates. The pack never contains the word car, depot, or ISO.

**Job:** One checklist engine. A template is the list of checks. A run is one pass of that template against a subject, by one person, with a result. A failed run does not change the subject. Grounding a car stays in Fleet. A nonconformance record stays out of v1.

### Owns / consumes

| Owns | Consumes |
| --- | --- |
| Template (key, label, subject kind, enabled) and its items | **media**: photos as Media ids |
| Run: template, subject kind + id + label snapshot, inspector user, started, finished, result | **documents** (optional): render the finished run |
| Item result: pass / fail / na, measure, text, photo ids | **support** (optional): a failed item may store a ticket id. The ticket is opened by the caller |
| `listRunsForSubject`, `getHomeSummary` | **scan** (optional): prefill a text item from a photo. Scan owns the pixels |
| | **Core ACL**: `admin.inspection`. App admin bypasses (`sf-staff-bypass`) |

Forms is not required. A pass / fail / measure / photo row is this pack's item, not a second form builder. Extra free-text questions can move to Forms later if a template outgrows the item types.

### Shape

| Concept | Fields |
| --- | --- |
| Template | key, label, subject kind, enabled |
| Item | template, order, label, response (`pass_fail` / `measure` / `text` / `photo`), required |
| Run | id, template key, subject kind + id + label snapshot, inspector user id, started at, finished at, result (`incomplete` / `pass` / `fail`) |
| Item result | run id, item id, value, Media ids, optional ticket id |

Tables in tree (I3): `sf_inspection_templates`, `sf_inspection_items`, `sf_inspection_runs`, `sf_inspection_results`. Plain text ids. Item stores template id as text (no FK). Run stores template key + subject label snapshot. Result stores Media ids and optional ticket id as text. No foreign keys to other packs.

### Rules that must survive

- A run never writes to another pack. Fail does not change a vehicle, a ticket, or a stock row.
- The subject label is a snapshot taken when the run starts.
- PrimeOne's odometer is a measure item on the seeded vehicle template. It is not a column on every run.
- InspecTra templates use their own subject kind. Adding one does not require a Fleet change.
- Deleting a template that any run uses is refused. Disabling it hides it from new runs.
- Member writes (starting and finishing a run) call Core `RateLimiter`.
- Pack off or authz failure returns `{ ok: false, reason: 'disabled' }` and writes nothing.
- Live `#__primeone_fleet_vehicle_logs` stay unimported until ops confirms those rows are real inspections.

### Seeds

| Site | Template | Subject kind |
| --- | --- | --- |
| PrimeOne | Vehicle checklist (odometer, notes, photos) | `fleet_vehicle` |
| InspecTra | One generic quality check, items edited by that site | A kind that site declares. Not `fleet_vehicle` |

### Surfaces and ACL

| Surface | Path / key |
| --- | --- |
| Templates and runs | `/admin/inspection` |
| My inspections | `/account/inspections` |
| ACL area | `inspection` → `admin.inspection` |

### Slices (one chat each)

| # | Slice | Done when |
| --- | --- | --- |
| I1 | Scaffold. Manifest, empty door, README Owns/Consumes | **Done in tree.** `defaultEnabled: false`. Door `inspection-api` / `runInspectionDoor`. Pack off → `disabled`. No tables. Fleet is not a require. ACL `admin.inspection`. Admin stub `/admin/inspection` |
| I2 | Templates and items | **Done in tree.** `sf_inspection_templates` + `sf_inspection_items`. Empty label / empty key / empty subject kind refused. Duplicate template key refused. Unknown response refused. Delete with run count above zero refused (items stay). Delete with run count zero removes template + items together. Disabled template stays on admin list; hidden from new runs. Pack off writes nothing. Admin `/admin/inspection` (Events shell). No seed |
| I3 | Start and finish a run. Item results. Photos as Media ids | **Done in tree.** `sf_inspection_runs` + `sf_inspection_results`. Start copies template key, subject kind/id, and subject label snapshot. One open (incomplete) run per template + subject; a second open run is refused. Disabled / missing template refused. Empty subject id or label refused. Finish refused while a required item has no value. pass_fail accepts pass / fail / na; measure and text are trimmed; photo stores Media ids (no upload). Finish sets pass or fail + finished at with item results in one transaction. Fail does not write another pack; a passed ticket id is stored as text and no ticket is opened. Start/finish call Core RateLimiter; refused limit writes nothing. Pack off writes nothing. Delete still uses the I2 run-count rule with the real count. Admin `/admin/inspection` run controls (Events shell). No public `/account/inspections`. No `getHomeSummary`. |
| I4 | `listRunsForSubject`, `getHomeSummary` | **Done in tree.** Unknown subject kind refused. Empty subject id refused. Known kind with no runs → []. Summary is unfinished (incomplete) + failed; pass is not a row. Pack off returns `disabled`. Company home loads `inspection-api`; a disabled door still omits that pack. Page ACL gate stays the four packs it has now. No public `/account/inspections`. No migration. I5 not started |
| I5 | PrimeOne vehicle seed, missing keys only. Fleet vehicle page section when both packs are on | **Not started.** Fleet off still allows a run. Documents off still finishes the run |

InspecTra's quality-management screens (nonconformance, corrective action, suppliers, sampling) are later slices or that site's own pack. They are not I1–I5.

## Fleet: what changes

Fleet stays as specified, with these edits. Nothing is scaffolded yet, so nothing is reworked.

| Item | Change |
| --- | --- |
| Slice 3 | Keeps leave, holidays, company rentals, home-run claims. **Loses** clothing requests, damage, faults, work reports. They become Support ticket kinds and Resources |
| Slice 4 | **Leaves Fleet.** The dated checklist becomes an Inspection template on subject `fleet_vehicle`. Fleet keeps no inspection tables |
| "Interim until later packs" table | Clothing and faults rows removed. The `work order with an assignee` parked item is solved by ticket assignment |
| Active drivers screen | Edits writable facts and vehicle access only. Clothing and damage status come off it |
| Vehicle page | Shows tickets through the Support door, and checklist runs through the Inspection door, when those packs are on |
| Slices 5–7 | Routes, clock-in, live map. Do **not** build before cutover. They are absent in the live Joomla site and the live use of any external tools is unknown. Build when someone works that way |

## Pages that store nothing

### Company home (staff)

**In tree** at `/admin/company` (Core admin page; not the Dashboard at `/admin`). Stores nothing. Leaving is in tree at `/admin/company/leaving` (also stores nothing). Inspection I4 is in tree (`defaultEnabled: false`) and is in the Company home door list (`inspection-api`).

Each pack's door exports `getHomeSummary(viewer, now?)` returning rows `{ key, label, count, href, tone }`. The page loads doors through `loadModuleDoor` (`onboarding-api-server`, `fleet-api`, `support-api`, `resources-api`, `inspection-api`) and renders the rows. A pack that is off, a missing export, a thrown call, or `{ ok: false, reason: 'disabled' }` shows nothing for that pack; other packs still render. Labels come from the pack rows. App admin or view on `admin.onboarding` / `admin.fleet` / `admin.support` / `admin.resources` may open the page. Inspection is not added to that page ACL gate.

| Row | Source |
| --- | --- |
| New applicants, open to-dos, events in 48 hours | Onboarding |
| Tomorrow's unfilled shifts, vehicles in service, rentals today | Fleet |
| New tickets, overdue tickets, unassigned | Support |
| Items out, low stock (0 until R4) | Resources |
| Failed or unfinished inspections | Inspection |

This is the "Coming up" page from the family plan with one more convention. It does not create a second store.

### Leaving (staff, one driver)

**In tree** at `/admin/company/leaving` (Core admin page). Stores nothing. Imports are not started. One page, one driver (`userId` query). It lists: held items (Resources `listHeldBy`), vehicle access (Fleet `listCarsForPerson`), open tickets (Support `listOpenTicketsForUser`), contract status (Documents `listDocumentLinks`), and the Onboarding status with its move to inactive (`writeOnboardingIdentityFacts`). A disabled door, missing export, or thrown call omits that section; others still render. Same staff gate as Company home. Move to inactive needs app admin or `admin.onboarding` edit. Does not clear phone, driver code, or station. Does not refuse the status move because items are still held. No DocuSign. No table and no pack.

### Driver home

The existing `driver-home` particle gets two tiles: "My requests" (`/account/requests`) and "My items" (`/account/items`). Seeded for the active status only, insert-if-missing (existing urls are not rewritten). Onboarding does not store the request or the item. Support and Resources stay optional. No new particle. S7 import gate is in tree; row import is not started ([support-s7-plan](./support-s7-plan.md)).

## Making it work for other courier companies

| Concern | Product (code) | PrimeOne seed (data) | Generic starter |
| --- | --- | --- | --- |
| Onboarding steps | Graph, forms, events | Application → contact → exam → trial → contract → active | Application → contract → active |
| Shift types and rules | Shift engine | 3tour, 4tour, express; horizons 60 / 30 days; 12 h lead time | One type; one horizon |
| Vehicle access tiers | Access list | Priority and secondary | One tier |
| Ticket kinds | Kind catalog | The seven above | Fault, damage, question |
| Resource types | Type catalog | Phone, fuel card, keys, vest, polo, pullover, coat | Phone, keys |
| Person flags | Identity facts | Trainer, Clearquote, home-run allow | None |
| Grants | `admin.*` areas | Mapped from live groups by ops | Staff, manager |

Two code-level issues to fix on the way, not before it:

- **Person flags.** Onboarding identity facts have `trainer`, Clearquote, and home-run as columns. That is PrimeOne in code. Move them to a small flag catalog before a second company uses it. Low priority, do not block anything.
- **Shift types.** Fleet's spec lists `3tour`, `4tour`, `express` and four manager-only types as constants. Make them a catalog from the first Fleet slice.

How a company is set up: a preset is a seed (statuses, kinds, types, tiles, mail starters) that runs only for missing keys, the way Onboarding slice 19 does. The layer doc has no preset concept, so a seed script plus module settings is enough. Hero owns brand and chrome only for PrimeOne (family decision 9), so company rules do not go there.

## Build order and go-live cut

The executable checklist is [primeone-action-plan](./primeone-action-plan.md). The waves below are the same order.

These waves are the PrimeOne order only. Onboarding starts now, beside Social polish. Social polish continues. PrimeOne is likely to go live first. Onboarding and these packs overlap little with Airsoft Nexus. Maps and Marketplace stay on the Airsoft Nexus track and continue in parallel. InspecTra may still ship earlier. Inspection I1–I4 belong to InspecTra. The PrimeOne vehicle seed stays in the waves below.

| Wave | Work | Why here |
| --- | --- | --- |
| 1 | Onboarding 26, 27, 13, 28, 14–19, 29, 22, 24, 30 | The person, the forms, and the live bookable and driver-code rules |
| 2 | Documents slice 6 | Done. Company contract in tree. Does not use DocuSign |
| 3 | Fleet 1–2, then Onboarding 31 | Stations, vehicles, access, shifts. Then the station list |
| 4 | Support S1–S6 | Requests and reports. A drop calls Fleet cancel. A handoff calls Fleet reassign |
| 5 | Fleet 3: leave, holidays, rentals, home-run | Each record type reconciles on its own export |
| 6 | Resources R1–R3 | Hand-over with a protocol, using Documents |
| 7 | Company home and Leaving (both in tree; both store nothing). Imports not started | Pages that store nothing |
| 8 | Imports, one per record type. Support S7 plan: [support-s7-plan](./support-s7-plan.md). Comparers write nothing. Nothing imported. Slice 1 is the import gate only | Joomla stays the system of record until that export matches. Do not invent a Joomla column map. Do not import until a real export exists and that type’s reconcile passes |

After PrimeOne cutover: Onboarding 20, 21, 23, 25. Inspection I5, once Fleet has a vehicle id. Fleet routes, clock-in, live map. Resources R4–R5. Ledger. Person-flag catalog. InspecTra quality-management slices beyond the checklist stay on the InspecTra track.

## Edits recorded with the decision

Done in the same change as [2026-12-03-company-pack-ownership](./decisions/2026-12-03-company-pack-ownership.md): the family index, Fleet plan and build spec, Onboarding remaining plan, fleet inventory, warehouse plan (superseded), Documents build spec, the live map, the layers page, and `sf-module-ownership.mdc`.

## Explicit non-goals

| Out | Why |
| --- | --- |
| Parcel tracking, dispatch planning, customer portal | Not in any current plan. The ticketing here is internal, for drivers and staff |
| Customer-facing support (public requesters) | The same engine could serve it later. Not designed here |
| Workflow builder, automation rules, SLAs with escalation | Over-complicated for v1 |
| Inbound email to ticket | Later, if wanted |
| A second form builder, file library, or mailer | Forms, Media, Email Manager |
| Purchasing, supplier, SKU prices | Not a warehouse pack |
| Payroll, bonus calculation, payouts | Ledger or Payments, later |
| PINs and full card numbers in any pack | See the Resources rules |
| Naming this pack InspecTra | InspecTra is the quality site. The pack is `product:inspection` |
| A second quality pack for nonconformance, corrective action, suppliers, or sampling | Later slices of `product:inspection` |
| Scan inside Inspection | `product:scan` reads pixels |
| Scaffolding Support, Resources, Inspection, or Fleet ahead of their wave | Ownership is accepted. The PrimeOne waves are the order for those packs |

## Merge test

A pack that cannot function while another pack is off is one pack. A section that hides when the other pack is off stays two packs.

| Pair | Can each run alone? | Result |
| --- | --- | --- |
| Support and Fleet | Yes. A question ticket needs no car. A shift needs no ticket | Separate. Vehicle kinds store a plain subject id |
| Support and Resources | Yes. A fault needs no stock row. A handover needs no ticket | Separate. The workwear ticket deep-links when both are on |
| Fleet and Inspection | Yes. InspecTra has no fleet. A shift needs no checklist | Separate |
| Resources and Warehouse | No. Both would own quantity | One pack: Resources. No `product:warehouse` |
| Inspection and a future quality pack | No. Nonconformance and sampling only exist to follow a run | Later slices of Inspection. No second pack |
| Company home | It stores nothing | A page, not a pack |

## Decisions

| # | Decision | State |
| --- | --- | --- |
| 1 | Support owns faults, damage, work reports, delays, shift-change requests, and workwear requests. Fleet stops owning those | Accepted 2026-12-03 |
| 2 | One ticket engine, id `product:support` | Accepted 2026-12-03 |
| 3 | Resources is the only stock pack. It replaces Warehouse. Purchasing, if ever needed, extends Resources or Shop | Accepted 2026-12-03 |
| 4 | Social polish continues. PrimeOne runs beside it and is likely to go live first. Onboarding and these packs overlap little with Airsoft Nexus. InspecTra may still ship earlier. Inspection I1–I4 are that site's work | Updated 2026-12-04 |
| 5 | Inspection is `product:inspection`. InspecTra is the site. A PrimeOne vehicle check is a template on `fleet_vehicle`. Nonconformance, corrective action, suppliers, and sampling are later slices of this pack | Accepted 2026-12-03 |
| 6 | Accepting a drop calls Fleet `cancel`. Accepting a handoff calls Fleet `reassign`. Support does not write a Fleet table. Rejecting the ticket leaves the shift | Accepted 2026-12-03 |
| 7 | Company home replaces Coming up. Analytics stays a later page. Both store nothing | Accepted 2026-12-03 |
| 8 | A depot is the Fleet station id when Fleet is on. When Fleet is off, Resources stores a plain depot key. No second station pack | Accepted 2026-12-03 |
| 9 | The car phone and the fuel card stay fields on the Fleet vehicle for the first build. Label and last four digits only. No PINs | Accepted 2026-12-03 |
| 10 | Do not import `#__primeone_fleet_vehicle_logs`. Routes, clock-in, and the live map stay after PrimeOne cutover until a live source exists | Accepted 2026-12-03 |
| 11 | PrimeOne wave order stands. Onboarding 20, 21, 23, and 25 wait until after cutover | Accepted 2026-12-03 |
| 12 | Trainer, Clearquote, and home-run stay Onboarding columns until a second courier company. Shift types are a Fleet catalog, not constants | Accepted 2026-12-03 |

The owner may add further items to this family. Add them as rows in the module table and the build order, not as new decisions, unless they change an ownership line.

## Check before building

- Layer rule checked: Support `requires` Forms, Media, Email Manager and Resources `requires` Media, so both are advanced modules. Neither is base.
- No preset or site-profile concept exists in the layer doc. Use a seed script plus module settings (Onboarding slice 19 is the pattern). Do not invent a Core preset port for this.
- `product:audit` reads the Core `sf_admin_audit` trail. Ticket entries and resource movements are domain history, not that audit trail. Keep them separate.
- Social reports stay in Social. They are content moderation, not a ticket thread. Support does not reuse that table.
- Confirm with ops whether any external tool is used for routes or clock-in today. Fleet slices 5–6 depend on it.
