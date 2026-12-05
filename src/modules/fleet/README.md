# product:fleet

Layer: advanced

Class: advanced — domain product. Hard `requires`: Media. `optionalRequires`: Onboarding. Does not hard-require or turn Onboarding on. `defaultEnabled: false`.

Status: slice 3 in tree (`defaultEnabled: false`). Stations, vehicles, access, shifts, leave, holidays, rentals, home-run claims, and staff admin screens. The booking-week comparer and leave comparer are in tree and write nothing. Nothing imported from Joomla. The holiday reconcile is not started. Routes, attendance, and the live map are not started. Admin chrome matches Events (Add + / Close create panels, form mosaic, bottom-right card actions, outlines list cards). Design: [fleet-pack-plan](../../../docs/project-context/docs/fleet-pack-plan.md). Coding slices: [fleet-build-spec](../../../docs/project-context/docs/fleet-build-spec.md).

## Owns

- Fail-closed door (`runFleetDoor`)
- Stations, vehicles, access, and the **shift** (one day, one fleet vehicle, one driver, one shift)
- Shift type catalog (seeded; not constants)
- Own-vehicle singleton (bookings store an empty vehicle id)
- Phone and fuel card as fields on the vehicle (label + last four digits only; no PINs, no full card numbers)
- Leave (user + date; blocks new occupying booking; does not cancel an existing shift)
- Holidays (annual / once / easter; do not refuse create; coverage helper skips the date)
- Rental companies and rentals (vehicle + date cell unbookable)
- Home-run claim (one per priority shift; figure stays on the claim until Ledger)
- **Routes** — ordered stops on a shift (later slice)
- **Attendance** — clock-in / out / breaks on that shift (later slice)
- Active-drivers UI editing only writable facts and vehicle access (later)

**Rule of thumb:** Fleet owns *stations, cars, and the shift*. Support will call `cancel` and `reassign` later and will not write Fleet tables. Clothing, faults, damage, and work reports are not Fleet records. Stock is Resources. Home-run money stays a figure until Ledger. Inspections are `product:inspection`.

## Consumes

- **media** — vehicle photos / interim vehicle files as `mediaId`
- **Core MapProvider** — route drawing (later). Live car positions are Maps trackables, not a second map stack
- **Core RealtimePort** — live car positions when they exist (later)
- **Core fact map** via Onboarding’s provider (`optionalRequires` Onboarding — legal call only). Book / approve call `isOnboardingUserBookable`; home-run reads `getOnboardingIdentityFacts` via `loadModuleDoor('onboarding-api-server')` (no static advanced→advanced import). This pack does not read Onboarding tables. Onboarding off or a disabled door is not bookable and refuses home-run. A car assignment does not make anyone bookable. This pack checks vehicle access itself
- **Core ACL** — `admin.fleet` (view / edit / manage). Staff bypass additive
- **documents** (optional later — vehicle files through shared renderer)
- **support** (optional — tickets for this vehicle). Fleet does not store the thread
- **inspection** (optional — checklist runs for this vehicle). Fleet does not store the run
- **ledger** (optional later — home-run figure may post as a line; not a payout)

## Public door

`@/modules/fleet/api` and `@/modules/fleet/api.server`. Door id: `fleet-api`.

Frozen exports on `api.server`: `bookShift`, `approveShift`, `cancelShift`, `reassignShift`, `getShift`, `listCarsForPerson`, `listStations`, `loadFleetSettings`, `getHomeSummary` (Company home rows). Pack off → `{ ok: false, reason: 'disabled' }` and work does not run. Does not import Onboarding’s store. Does not call `getMailer()`.

## Admin surfaces

| Path | Role |
| --- | --- |
| `/admin/fleet/stations` | Depot catalog |
| `/admin/fleet/vehicles` | Fleet inventory + own-vehicle singleton |
| `/admin/fleet/shifts` | Shift list + shift-type catalog (no dispatcher grid) |
| `/admin/fleet/leave` | Leave days |
| `/admin/fleet/holidays` | Holiday calendar |
| `/admin/fleet/rentals` | Rental companies + rental cells |
| `/admin/fleet/home-run` | Home-run claims |

ACL area `fleet` → `admin.fleet`. App admin and `admin.fleet` edit may write.

## Boot and jobs

None.

## Schema

`src/modules/fleet/schema.ts` — slice 2 tables plus `sf_fleet_leave`, `sf_fleet_holidays`, `sf_fleet_rental_companies`, `sf_fleet_rentals`, `sf_fleet_home_run_claims`. Plain text ids. No foreign keys to other packs.
