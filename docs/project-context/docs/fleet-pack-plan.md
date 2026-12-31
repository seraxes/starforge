---
kind: reference
last_verified: 2026-12-05
---
# product:fleet — pack plan

**Status:** Slice 3 in tree (`src/modules/fleet`, `defaultEnabled: false`). Stations, vehicles, access, shifts, leave, holidays, rentals, home-run claims, and staff admin screens. Nothing imported from Joomla. Routes are not started. Live map: [architecture-current](./architecture-current.md).  
**Placement:** Advanced module (`product:fleet`). Not Core. Not base. Not Hero.  
**Family index:** [primeone-pack-plans](./primeone-pack-plans.md).  
**Principle:** Never rebuild an existing module’s job ([modular-core](../principles/modular-core.md), [sf-module-ownership](../../../.cursor/rules/sf-module-ownership.mdc), [sf-architecture](../../../.cursor/rules/sf-architecture.mdc)).

## Ownership

| Owns | Consumes |
| --- | --- |
| Stations, vehicles, access, and the **shift** (one day, one fleet vehicle, one driver, one shift) | **media** (vehicle photos / interim vehicle files as `mediaId`) |
| **Routes** — ordered stops on a shift, drawn with MapProvider; 3 / 4 / Express count on the shift | **Core MapProvider** for route drawing. Live car positions are Maps trackables, not a second map stack |
| **Attendance** — actual start, end, and breaks on that shift | **Core RealtimePort** (live car positions when they exist) |
| Leave, holidays, company rental / take-home loans, home-run claim | **Core fact map** via Onboarding’s provider (`optionalRequires` Onboarding — legal call only) |
| Phone and fuel card as fields on the vehicle. No PINs, no full card numbers | **Core ACL** (`admin.fleet`; staff bypass additive) |
| Active-drivers UI editing only writable facts and vehicle access | **documents** (optional later — vehicle files through shared renderer) |
| | **support** (optional — tickets for this vehicle). Fleet does not store the thread |
| | **inspection** (optional — checklist runs for this vehicle). Fleet does not store the run |
| | **ledger** (optional later — home-run figure may post as a line; not a payout) |

**Rule of thumb:** Fleet owns *stations, cars, and the shift*. Routes and attendance are Fleet records, not separate packs. Book / approve ask the fact map; if Bookable is deny, they refuse. Fleet does not read Onboarding tables, does not hard-require Onboarding, and does not turn Onboarding on.

## Public door

`@/modules/fleet/api` and `@/modules/fleet/api.server`. Door id: `fleet-api`.

Frozen exports:

- `bookShift`, `approveShift`, `cancelShift`, `reassignShift`. Support will call cancel for an accepted drop and reassign for an accepted handoff. Support does not write Fleet tables
- `getShift`; `listCarsForPerson`; `listStations`
- Create / approve paths call Onboarding for the bookable flag. The flag off, or Onboarding off, refuses. This pack checks vehicle access itself
- `loadFleetSettings` (fact names, sources, missing-source behavior — empty until later)

Pack off → `{ ok: false, reason: 'disabled' }` and work does not run. Cross-pack callers use this door only. Private `store` / `schema` / `actions` stay inside the pack. Does not require Forms.

## Domain shape (slices 2–3 tables in tree)

| Concept | Role |
| --- | --- |
| **Station** | Depot catalog. Onboarding stores a station id and reads this list. The person card does not keep a second station table |
| **Vehicle** | Fleet car; access; interim Media ids for files until Documents |
| **Shift** | One day × one vehicle × one driver; status machine. Shift types are a catalog. PrimeOne seeds `3tour`, `4tour`, `express`, and the manager-only keys. They are not constants |
| **Route** | Ordered stops on a shift; no route without a shift |
| **Attendance** | Clock-in / out / breaks on that shift; no clock-in that is not a fleet shift |
| **Leave** | Blocks a new occupying booking; does not cancel one already there |
| **Holiday** | Shown on the grid. Does not block create. Coverage skips that date |
| **Loan / rental** | Company rental day (unbookable); taking the car home |
| **Home-run claim** | One claim per fleet booking; priority access + home-run fact; two legs. Until Ledger: figure stays on the claim, not a payout |
| **Vehicle phone / fuel card** | Label and last four digits on the car. Not a Resources item in the first build |

## Shift rules

- Priority books as `sent` and locks the day. `pending_approval` holds the slot. A second secondary request is refused. A priority create rejects that pending row, then inserts `sent`.
- One pending request per vehicle per day.
- Statuses: `pending_approval`, `sent`, `accepted`, `accepted_changed`, `accepted_changed_params`, `accepted_no_tour`, `awaiting_transfer`, `rejected`, `cancelled`, `completed`. `awaiting_transfer` holds the day. `rejected`, `cancelled`, and `completed` free it.
- `accepted*` is dispatcher confirmation, not who may book the car.
- Start grid 04:00–09:00, step 15 minutes. Driver-created `4tour` only through 06:00 inclusive. Express is its own type.
- Priority horizon 60 days, and own vehicle uses that horizon. Secondary horizon 30 days. Cancel lock 14 days. Lead time 12 hours.
- Staff who may book for anyone skip the lead time on create. Dispatch and approve include that right. They still cannot book a person Onboarding calls not bookable. Onboarding off means not bookable. A car assignment does not make a recruiting, inactive, closed, or banned person bookable.
- Own vehicle is not a fleet car. Every active driver can book it as `sent` on a published station. The car slot stays empty.
- Leave blocks a new occupying booking. It does not cancel one already there. A holiday does not block create.
- A rented day cannot be booked.
- A driver who leaves active keeps an occupying booking.
- Home run: one claim per fleet booking, priority access plus the home-run fact, two legs. `max(0, km − free) × rate`, default rate 120. Approve snapshots the figures. Cancel or reject of the shift deletes the claim.

## Interim until later packs

| Until | Fleet keeps |
| --- | --- |
| Documents | Vehicle files as Media ids on the car |
| Ledger | Home-run figure on the claim (not a payout) |
| Support | Nothing. Faults, damage, and requests are not interim Fleet rows |
| Resources | Nothing. Stock is not a Fleet table. Phone and fuel card stay on the vehicle anyway |

## Admin surfaces and ACL (planned)

| Surface | Path / key |
| --- | --- |
| Stations | `/admin/fleet/stations` |
| Schedule | Dispatcher grid + driver calendar |
| My tours / Workdays | Driver views; leave and holidays |
| All vehicles | Fleet inventory |
| Loans / rentals | Operational records. Faults and inspections are deep links when those packs are on |
| Live map | Depot pins and last-known positions on a **Maps** record. Fleet adapters push. [fleet-live-map-plan](./fleet-live-map-plan.md) |
| Active drivers | Edit writable facts only (through fact map) |
| Routes / Clock-in | On the shift |
| ACL area | `fleet` → `admin.fleet` (view / edit / manage). Approve, dispatch, book-for-other, operations. App admin bypasses. |

Staff menus stay additive (`sf-staff-bypass`).

## Slice order

One slice per chat. Stop when that slice’s checks pass.

1. **Scaffold** — **In tree.** `src/modules/fleet` manifest (`layer: advanced`), hard `requires`: Media; `optionalRequires`: Onboarding; empty public door; README Owns/Consumes; registry generate. No tables. `defaultEnabled: false`.
2. **Shifts against the fact map** — **In tree.** Book / approve / cancel; Bookable deny fail-closed. The booking-week comparer is in tree and writes nothing. Nothing imported.

3. **Leave, rental, home run, holidays.** **In tree.** The leave comparer, holiday comparer, rental-company comparer, rental comparer, and home-run comparer are in tree and write nothing. Nothing imported. The Support service-issue comparer is in tree; it writes nothing. Nothing was imported. The damage comparer is in tree (`reconcileDamage`); it writes nothing. Nothing was imported. The work-report comparer is in tree (`reconcileWorkReport`); it writes nothing. Nothing was imported. The item-request comparer is in tree (`reconcileItemRequest`); it writes nothing. Nothing was imported. The delay-report comparer is in tree (`reconcileDelayReport`); it writes nothing. Nothing was imported. The Support S7 import gate is in tree; row import is not started. Routes not started. Not clothing, damage, faults, or work reports.
4. **Routes** on the shift (MapProvider). After PrimeOne cutover, and only once a live source exists.
5. **Clock-in** (attendance on the shift). Same gate as routes.
6. **Live positions** (depot pins on a Maps record → Ecofleet/Mtrack push). Detail: [fleet-live-map-plan](./fleet-live-map-plan.md), slices **7a–7f** in [fleet-live-map-action-plan](./fleet-live-map-action-plan.md). Fleet `optionalRequires` Maps. Maps does not require Fleet. Same gate as routes.
7. Later bridges: Documents for vehicle files; Ledger for the home-run post. No warehouse bridge.

A work order with an assignee, and “keys signed out to this person until Thursday,” wait until someone works that way.

## Explicit non-goals

| Out | Why |
| --- | --- |
| Separate routes or attendance packs | Inside this pack |
| Phases, form answers, training scores | `product:onboarding` |
| Reading Onboarding tables | Fact map only |
| Hard-requiring or auto-enabling Onboarding | `optionalRequires` only |
| Shifts as Events tickets, or cars written onto an event room | A shift is not a ticket. Vehicle dots use a separate Maps follow record |
| PDF template library | Documents (or interim Media ids) |
| Warehouse quantities | `product:resources`. There is no `product:warehouse` |
| Ticket threads, checklist runs | Support and Inspection |
| Payments / cart / invoices inside Fleet | `product:payments` |
| Starting ahead of Social → Marketplace | Live map |

## Admin chrome

Open. Stations, vehicles, and shifts use the Events / Layouts / Page Settings shell: same buttons, cards, fields, and card actions. No second admin skin. Rule: [sf-ui-design](../../../.cursor/rules/sf-ui-design.mdc).

## Related

- Build spec (slice 3 in tree): [fleet-build-spec](./fleet-build-spec.md)
- Live GPS (proposed): [fleet-live-map-plan](./fleet-live-map-plan.md), [fleet-live-map-action-plan](./fleet-live-map-action-plan.md), [maps-product-plan](./maps-product-plan.md), [2026-11-28-maps-vs-tacmap](./decisions/2026-11-28-maps-vs-tacmap.md)
- Family index: [primeone-pack-plans](./primeone-pack-plans.md)
- Onboarding (fact provider): [onboarding-pack-plan](./onboarding-pack-plan.md)
- Documents: [documents-pack-plan](./documents-pack-plan.md)
- Ownership: [2026-12-03-company-pack-ownership](./decisions/2026-12-03-company-pack-ownership.md), [company-pack-plan](./company-pack-plan.md)
- Later: [ledger-pack-plan](./ledger-pack-plan.md). Warehouse is replaced by Resources
- Live map: [architecture-current](./architecture-current.md)
- Layers: [platform-module-layers](./platform-module-layers.md)
