---
kind: reference
last_verified: 2026-12-05
---
# product:fleet — build spec

**Status:** Slice 3 in tree (`src/modules/fleet`, `defaultEnabled: false`). Stations, vehicles, access, shifts, leave, holidays, rentals, home-run claims, and staff admin screens. Nothing imported from Joomla. Routes are not started. Slices 4–7 not started. Live map: [architecture-current](./architecture-current.md).  
**Pack plan:** [fleet-pack-plan](./fleet-pack-plan.md). **Family order:** [primeone-action-plan](./primeone-action-plan.md) waves **3** and **5**.  
**Inventory:** [primeone-inventory-fleet](./primeone-inventory-fleet.md). **Coverage:** [primeone-coverage-plan](./primeone-coverage-plan.md).

## Shared rules

- Joomla stays the system of record until this slice’s reconcile passes.
- Never import passwords. First login sets a new password ([migration-users-events](../../ops/migration-users-events.md)).
- No numeric Joomla group ids. Core ACL only. Staff bypass stays additive ([sf-staff-bypass](../../../.cursor/rules/sf-staff-bypass.mdc)).
- Media owns file bytes. This pack stores `mediaId`. Email Manager owns send. The first shift slice does not add Fleet mail starters (live Fleet has no outbound mailer).
- Book / approve ask Onboarding’s public door. Bookable deny refuses. This pack does not read Onboarding tables, does not hard-require Onboarding, and does not turn Onboarding on. Stations are this pack’s catalog. Onboarding reads them through this door. No new Core port.
- Routes and attendance stay in this pack. Route lines use Core MapProvider. Live car positions are Maps trackables (Fleet adapters push). A shift is not an Events ticket. Cars are not written onto an event room.
- Home-run money stays a figure on the claim until Ledger. Clothing requests, faults, damage, and work reports are Support tickets. Counted stock is Resources. This pack does not store them.

## Door

`@/modules/fleet/api` and `@/modules/fleet/api.server`. Door id: `fleet-api`.

Frozen exports: `bookShift`, `approveShift`, `cancelShift`, `reassignShift`, `getShift`, `listCarsForPerson`, `listStations`, `loadFleetSettings`. Pack off → `{ ok: false, reason: 'disabled' }` and work does not run. Book / approve call `isOnboardingUserBookable` via `loadModuleDoor('onboarding-api-server')` (no static advanced→advanced import). Support will call `cancel` and `reassign` later. This pack does not take a ticket table.

Hard `requires`: Media. `optionalRequires`: Onboarding. `layer: advanced`. `defaultEnabled: false`.

## Slices (one chat each)

| # | Slice | Family wave | Done when |
| --- | --- | --- | --- |
| 1 | Scaffold: manifest, empty door, README Owns/Consumes, registry generate. No tables. **In tree.** | 3 | `check:atomic` if the manifest/door lands |
| 2 | Stations, vehicles, access, shifts. Book / approve / cancel. Bookable deny fail-closed. **In tree.** Nothing imported. | 3 | One exported week matches before any booking import |
| 3 | Leave, holidays, company rentals, home-run claims. Not clothing, damage, faults, or work reports. **In tree.** Nothing imported. Routes not started. | 4 | Each record type reconciles on its own export |
| 4 | Routes: ordered stops on a shift, drawn with MapProvider. | after cutover | No import until a live source exists |
| 5 | Attendance: clock-in, clock-out, breaks on that shift. | after cutover | No import until a live source exists |
| 6 | Live map: depot pins, then last-known position (MapProvider + RealtimePort). | after cutover | No import. Live poll-to-reload is not GPS |
| 7 | Later bridges: Documents for vehicle files; Ledger for the home-run figure. | later | No warehouse bridge. Stock is Resources |

## Shifts (slice 2)

One day × one fleet vehicle × one driver.

| Field | Values / rule |
| --- | --- |
| Status | `pending_approval`, `sent`, `accepted`, `accepted_changed`, `accepted_changed_params`, `accepted_no_tour`, `awaiting_transfer`, `rejected`, `cancelled`, `completed` |
| Driver shift type | Catalog. PrimeOne seeds `3tour`, `4tour`, `express`. Not constants |
| Manager-only shift type | `1tour`, `2tour`, `regional`, `regional_city` (live `BookingRulesService`; not on the driver calendar) |
| Access on the booking | `priority` or `secondary` (vehicle access row, not a Joomla group) |
| Starts | Requested start, confirmed start. Grid 04:00–09:00, step 15 minutes. Driver-created `4tour` only through 06:00 inclusive. |
| Horizons | Priority 60 days. Secondary 30 days. Cancel lock 14 days. Lead time 12 hours. Book-for-other skips lead time on create and still cannot book a person the fact map calls not bookable. Dispatch and approve include book-for-other. |

Rules that must survive:

- Priority books as `sent` and locks the day. `pending_approval` holds the slot. A second secondary request for that car and day is refused. A priority create rejects that pending row and then inserts `sent`.
- One pending request per vehicle per day.
- Occupying statuses are `sent`, `accepted`, `accepted_changed`, `accepted_changed_params`, `accepted_no_tour`, and `awaiting_transfer`. `rejected`, `cancelled`, and `completed` free the car and the driver.
- A driver may withdraw `pending_approval` at any time. An occupying shift can be cancelled by the driver only when the date is after today plus 14 days.
- `accepted*` is dispatcher confirmation, not who may book the car.
- A rented day cannot be booked.
- Leave blocks a new occupying booking. It does not cancel one already there.
- A driver who leaves active keeps an occupying booking.

### Stations and vehicles (same slice)

| Record | Fields (decision level) |
| --- | --- |
| Station | Short name, title, address, published, ordering. Contacts: role `dispatcher` \| `supervisor`, name, phone, email. No lat/lng until the live-map slice. |
| Vehicle | Depot, plate, make, model, VIN, release date, notes, status `available` \| `service` \| `unavailable`, fuel-card fields, car-phone fields, coordinator. |
| Vehicle access | User id + `priority` \| `secondary`. |
| Vehicle file | `registration` or `insurance` as a Media id on the car until Documents. |
| Own vehicle | Singleton coordinator + managers. Not a fleet car. Every active driver can book it as `sent` on a published station. The car slot stays empty. |
| Vehicle managers | Linked user, name, phone, email. |

## Operational records (slice 3)

Clothing requests, damage, faults, and work reports are not Fleet records. The field lists under those names are the import shape for Support and Resources ([2026-12-03-company-pack-ownership](./decisions/2026-12-03-company-pack-ownership.md)).

| Record | Fields (decision level) | Import |
| --- | --- | --- |
| Leave | User id + date. No status enum. | Yes, after a date-list reconcile |
| Holiday | Kind `annual` \| `once` \| `easter` (offsets −2 / 1 / 50 on the live site). Does not block create. The coverage counter skips that date. A shift on the holiday still shows. | Yes |
| Rental company | Name, published | Yes |
| Rental | Vehicle, company, date, label, note. Blocks that calendar cell. | Yes |
| Home-run claim | One per booking. Took user, return user, return date, km, free km, rate (live default 120), status `pending` \| `approved` \| `denied`. Money is `max(0, km − free) × rate` on each leg. Approve snapshots km, free km, and rate. Cancel or reject of the shift deletes the claim. Figure stays on the claim. | Yes |
| Clothing / equipment type | Category `clothing` \| `equipment`, title, sizes | Yes |
| Item request | User, type, size, quantity, status `requested` \| `ordered` \| `handed_over` \| `rejected`. No stock draw. | Yes |
| Damage | User, vehicle, booking, date, amount. Files `report` \| `photo` as Media ids. No status machine. | Yes |
| Fault / service issue | Vehicle, type (`missing_phone`, `faulty_phone`, `missing_fuel_card`, `check_engine`, `accident`, `other`, `washer_fluid`, `wiper`, `tire_wear`, `adblue`, `supply_other`), status `submitted` \| `in_progress` \| `done`, files as Media ids. | Yes |
| Work report | User, body, same status trio, photos as Media ids. | Yes |

Home-run **allow** and **free km** are Onboarding facts. Active Drivers writes them through the fact map. This slice stores the claim only.

## Inspections

Not this pack. A checklist template and run belong to `product:inspection`, subject `fleet_vehicle`. Odometer is a measure item on the PrimeOne template. Do not import `#__primeone_fleet_vehicle_logs` or `_vehicle_photos`. Those tables have no PHP writer.

## Routes, attendance, live map (slices 5–7)

| Slice | Build | Import |
| --- | --- | --- |
| Routes | Ordered stops on an existing shift. No route without a shift. Draw with MapProvider. | None — not in `com_primeone_fleet` |
| Attendance | Actual start, end, and breaks on that shift. No clock-in that is not a fleet shift. | None |
| Live map | Depot pins on a Maps record (geocode station address), then last-known vehicle positions pushed into Maps. Ecofleet / Mtrack adapters — [fleet-live-map-plan](./fleet-live-map-plan.md), [fleet-live-map-action-plan](./fleet-live-map-action-plan.md) (7a–7f). | None. `PollService` page reload is not a map |

External route or clock tools outside this component are **unknown (ops)**. Do not invent an import for them.

## Fact map (consumed, not stored)

| Fact | If Onboarding is off |
| --- | --- |
| Name, email | Still the Core user |
| Phone | Profiles phone |
| Driver code | Blank |
| Station | This pack’s catalog. Not an Onboarding fact |
| Bookable | Deny. This pack does not invent a bookable driver while Onboarding is off |
| Home-run allow, free km | Home-run hidden |
| Trainer, Clearquote | Switches hidden |

Writable person facts save back through Onboarding’s public door. Active Drivers edits those facts plus Fleet-owned vehicle access. Clothing and damage status are not on this screen. There is no Core fact-map port.

## ACL

| Grant | Live action | SF |
| --- | --- | --- |
| Approve a pending booking | `fleet.approve` | `admin.fleet` edit (approve action) |
| Set dispatcher status | `fleet.dispatch` | `admin.fleet` edit (dispatch action) |
| Book for another driver | `fleet.book.any` | `admin.fleet` edit (book-for-other action) |
| Operations screens | `fleet.operations` | `admin.fleet` edit (operations action) |

Opening a staff screen is the grant. Writing checks the action. App admin bypasses. Which live groups hold these actions is **unknown (ops)**.

## Reconcile before booking import (slice 2)

Live exports to match before any booking row is imported:

| Export | Contents | Proof |
| --- | --- | --- |
| CSV grid | Date × vehicle. Cell = driver, depot/time, shift, status, or rental label. | `BookingsModel::buildCsv` |
| XLSX roster | One sheet per station plus a full sheet. Name/id and shift. Statuses limited to `sent` and `accepted*`. | `RosterWorkbook.php` |
| CSV roster | Same roster when XLSX is unavailable. | `RosterWorkbook::csv` |

The component has no import tool. The week comparer is in tree (`reconcileBookingWeek`). It compares already-normalized date, vehicle, driver, and status keys and does not write a row. The leave comparer is in tree (`reconcileLeave`). It compares already-normalized date and userKey rows and does not write a row. The holiday comparer is in tree (`reconcileHoliday`). It compares already-normalized kind + month/day, onceDate, or easterOffset rows and does not write a row. The rental-company comparer is in tree (`reconcileRentalCompany`). It compares already-normalized name + published rows and does not write a row. The rental comparer is in tree (`reconcileRental`). It compares already-normalized date, vehicleKey, companyKey, label, and note rows and does not write a row. The home-run comparer is in tree (`reconcileHomeRun`). It compares already-normalized shiftKey, users, return date, both legs, and status rows and does not write a row. Nothing was imported. The Support service-issue comparer is in tree (`reconcileServiceIssue`); it writes nothing. Nothing was imported. The damage comparer is in tree (`reconcileDamage`); it writes nothing. Nothing was imported. The work-report comparer is in tree (`reconcileWorkReport`); it writes nothing. Nothing was imported. The item-request comparer is in tree (`reconcileItemRequest`); it writes nothing. Nothing was imported. The delay-report comparer is in tree (`reconcileDelayReport`); it writes nothing. Nothing was imported. The Support S7 import gate is in tree; row import is not started. Starforge import for bookings is written only after one exported week matches. Other slice 3 records reconcile on their own exports. Do not migrate OS Services Booking rows (`mod_osb_fleet_overview`, `mod_osb_history`).

## Admin surfaces

| Surface | Path |
| --- | --- |
| Stations | `/admin/fleet/stations` |
| Schedule | Dispatcher grid + driver calendar |
| My tours / leave / holidays | Driver views |
| Vehicles | Inventory, including own-vehicle |
| Rentals / home-run | Operational records. Faults are Support. Checklists are Inspection |
| Active drivers | Writable facts via fact map + Fleet access |
| Routes / clock-in | On the shift |
| Live map | Slice 6, after cutover |

## Gaps

| Gap | Disposition |
| --- | --- |
| `accepted_changed_params` and manager-only shift types | In slice 2. Already on the pack plan. |
| Key-out loan (“signed out until Thursday”) | Out of these slices. Pack plan parks it until ops works that way. |
| Fleet booking / approve email | Omit from slice 2. Live code has no mailer. A later slice may add Email Manager starters; this spec does not. |
| Depot lat/lng, routes, clock-in, GPS map | Slices 5–7 (+ live positions 7a–7f on Maps). No import. [fleet-live-map-action-plan](./fleet-live-map-action-plan.md) |
| `vehicle_logs` PHP unused | Inspection. Do not import. Not a Fleet table. |
| Home-run payout | Ledger later. Figure stays on the claim. |
| Clothing stock quantity | Resources. The request is a Support ticket. |
| OSB modules and package zips | Drop. |
| Company home / Leaving / Analytics | Pages over these rows. This pack does not store them. |

## Related

- Pack plan: [fleet-pack-plan](./fleet-pack-plan.md)
- PrimeOne order: [primeone-action-plan](./primeone-action-plan.md)
- Live GPS sources (proposed): [fleet-live-map-plan](./fleet-live-map-plan.md), [fleet-live-map-action-plan](./fleet-live-map-action-plan.md), [maps-product-plan](./maps-product-plan.md)
- Fact provider: [onboarding-build-spec](./onboarding-build-spec.md)
- Vehicle files later: [documents-build-spec](./documents-build-spec.md)
- Later money: [ledger-pack-plan](./ledger-pack-plan.md). Stock: [company-pack-plan](./company-pack-plan.md) (`product:resources`). Warehouse is superseded.
- Live map: [architecture-current](./architecture-current.md)
