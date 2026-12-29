---
kind: reference
last_verified: 2026-12-29
---
# PrimeOne packs — plan index

**Status:** Onboarding slices 1–12 are in tree. Slice 26 is done. Documents slices 1–6 are in tree. QES D1–D10 are closed on [documents-qes-plan](./documents-qes-plan.md). The Onboarding caller stays. Both stay default-off. Onboarding continues now, beside Social polish. Social polish continues. PrimeOne is likely to go live first. Onboarding and these packs overlap little with Airsoft Nexus. Fleet, Support, Resources, and the PrimeOne inspection seed follow the action-plan waves. Do not scaffold them ahead of that order. Warehouse is replaced by Resources. Ledger stays later. InspecTra may use Inspection earlier. Live map: [architecture-current](./architecture-current.md).  
**Coverage / inventory:** [primeone-coverage-plan](./primeone-coverage-plan.md) — [drivers](./primeone-inventory-drivers.md) · [fleet](./primeone-inventory-fleet.md) · [crosscut](./primeone-inventory-crosscut.md).  
**Build specs:** [onboarding](./onboarding-build-spec.md) (slices 1–12 in tree; remaining [onboarding-remaining-plan](./onboarding-remaining-plan.md)) · [fleet](./fleet-build-spec.md) · [documents](./documents-build-spec.md) · [documents QES](./documents-qes-plan.md) (Fleet still parked).  
**Source note:** [primeone-for-claude](../../review/primeone-for-claude.txt) (review draft; these files are the filed shape).  
**Principle:** Never rebuild an existing module’s job ([modular-core](../principles/modular-core.md), [sf-module-ownership](../../../.cursor/rules/sf-module-ownership.mdc), [sf-architecture](../../../.cursor/rules/sf-architecture.mdc)).

## Packs in this family

| Pack | Standing | Plan |
| --- | --- | --- |
| `product:onboarding` | Unparked. Slices 1–12 in tree (`defaultEnabled: false`). Remaining slices 13–31 are open | [onboarding-pack-plan](./onboarding-pack-plan.md) · [build spec](./onboarding-build-spec.md) · [remaining](./onboarding-remaining-plan.md) |
| `product:fleet` | Follows the PrimeOne waves, beside Social polish. Stations, vehicles, shifts, leave, rentals, home-run. Routes and attendance after cutover | [fleet-pack-plan](./fleet-pack-plan.md) · [build spec](./fleet-build-spec.md) |
| `product:documents` | Slices 1–6 in tree (`defaultEnabled: false`). Slice 6 company contract is in tree. QES D1–D10 are closed. The Onboarding caller stays | [documents-pack-plan](./documents-pack-plan.md) · [build spec](./documents-build-spec.md) · [QES plan](./documents-qes-plan.md) |
| `product:ledger` | Later — not first build | [ledger-pack-plan](./ledger-pack-plan.md) |
| `product:warehouse` | Superseded by `product:resources` | [warehouse-pack-plan](./warehouse-pack-plan.md) |
| `product:support` | Follows the PrimeOne waves, beside Social polish. One ticket engine | [company-pack-plan](./company-pack-plan.md) |
| `product:resources` | Follows the PrimeOne waves, beside Social polish. Replaces warehouse | [company-pack-plan](./company-pack-plan.md) |
| `product:inspection` | Parked for the PrimeOne vehicle seed. InspecTra may use the checklist earlier | [company-pack-plan](./company-pack-plan.md) |

## Agreed decisions (shared)

1. **Training** lives inside Onboarding. No separate training pack. Our instructors are identity `trainer=true` Core users; the Training calendar is their slots only; external trainers stay event-local courier name/phone with no slot ([2026-12-10-onboarding-trainer-identity](./decisions/2026-12-10-onboarding-trainer-identity.md)).
2. **The person is the Core user.** Name and email always come from that user. Onboarding and Fleet do not keep a second copy of the account.
3. **Person facts travel through public doors.** No new Core port. Fleet `optionalRequires` Onboarding and reads phone, driver code, bookable, home-run, trainer, and Clearquote from `@/modules/onboarding/api`. Onboarding `optionalRequires` Fleet and reads the station list from `@/modules/fleet/api`. Neither pack hard-requires the other, turns the other on, or reads the other’s tables.
4. **Bookable** is the Onboarding status flag only. Seeded `active` is on. A car assignment does not make a recruiting, inactive, closed, or banned person bookable. Onboarding off means not bookable. Fleet checks vehicle access itself.
5. **Routes** and **attendance** live inside Fleet. Route lines use Core MapProvider. Live car positions are Maps trackables ([maps-product-plan](./maps-product-plan.md)). Attendance is clock-in on a Fleet shift.
6. **`product:documents`** is shared: subjects are the Core user, an onboarding record, and a fleet vehicle. Media keeps the bytes. Invoices stay in Payments.
7. **Ledger** stays later. **Warehouse** is replaced by Resources. There is no second stock pack.
8. **Support, Resources, and Inspection** stay separate from Fleet. Each can run with the others off. A pack that cannot function while another is off is one pack. Decision: [2026-12-03-company-pack-ownership](./decisions/2026-12-03-company-pack-ownership.md).
9. **Company home** is the Coming up page. It stores nothing. Analytics stays a later page.
10. **Hero** owns brand and chrome only — no shifts, phases, or tests.
11. Social polish continues. PrimeOne runs beside it and is likely to go live first. Onboarding and these packs overlap little with Airsoft Nexus. PrimeOne is the low-traffic site used to find Starforge bugs. InspecTra may still ship earlier.

## Fact map (Fleet reads)

| Fact Fleet shows | PrimeOne source | If Onboarding is off |
| --- | --- | --- |
| Name, email | Core user | Still the user |
| Phone | Onboarding, else Profiles phone | Profiles phone |
| Driver code | Onboarding `driverCode` | Blank |
| Station | Fleet station catalog. Onboarding stores the chosen station id | No station list |
| Bookable | Status flagged bookable. Seeded `active` is on | Not bookable. Fleet still checks vehicle access itself |
| Home-run allow, free km | Onboarding | Home-run hidden |
| Trainer, Clearquote | Onboarding, writable from Fleet | Switches hidden |

Writable facts save back through the same provider. Fleet still does not know phases or form rows.

## What Starforge already owns

Do not rebuild: Core users/groups/grants; `product:media` (files); `product:forms` (schemas); `product:email-manager` (`emitEmailTrigger`); `product:profiles` (name, avatar, generic contact); Core MapProvider (map tiles); Core RealtimePort (live push); `product:payments` (checkout, VAT, invoices); `product:events` (public ticketed events — a shift is not a ticket); `product:maps` (the live map — Fleet pushes vehicle positions; cars do not go on an event room).

## Pages, not packs

| Page | Role |
| --- | --- |
| Company home | The Coming up page. Counts and links from each pack's `getHomeSummary`. Stores nothing |
| Analytics | The same rows over a range. Later. No second store |
| Documents list | Links to files the packs already produce. Documents owns the subject link |

## Build order (when unparked)

Onboarding starts now, beside Social polish. Social polish continues. PrimeOne is likely to go live first. The slice checklist is [primeone-action-plan](./primeone-action-plan.md). Ownership detail: [company-pack-plan](./company-pack-plan.md).

1. Onboarding 26, 27, 13, 28, 14–19, 29, 22, 24, and 30.
2. Documents slice 6, the company contract — in tree. QES D1–D10 are closed on [documents-qes-plan](./documents-qes-plan.md). The Onboarding caller stays. Joomla stays the system of record until that record type’s reconcile passes.
3. Fleet stations, vehicles, access, shifts. Then Onboarding 31. Match an exported week before importing any.
4. Support. Accepting a drop calls Fleet cancel. Accepting a handoff calls Fleet reassign.
5. Fleet leave, holidays, rentals, home-run.
6. Resources handover. Company home.
7. Imports, each after its own reconcile.
8. After cutover: Onboarding 20, 21, 23, 25. PrimeOne vehicle inspection seed. Routes, clock-in, live map, only if a live source exists. Ledger when a second money caller needs it.

Each slice imports its own rows when a reconciliation matches. The current Joomla site stays the system of record for anything not yet cut over. Users set a new password on first login.

## Grants (planned)

| Grant | Pack |
| --- | --- |
| Onboarding staff, trainer, training manager | Onboarding |
| Approve, dispatch, book for another driver, fleet operations | Fleet |
| Documents staff | Documents |
| Support staff, Resources staff, Inspection staff | Those packs |
| Later: ledger | Ledger |

Opening a page is the grant. Writing checks the action. Pack code does not test legacy numeric group ids. Staff bypass stays additive ([sf-staff-bypass](../../../.cursor/rules/sf-staff-bypass.mdc)).

## Explicit non-goals (family)

| Out | Why |
| --- | --- |
| Separate training / routes / attendance packs | Owned inside Onboarding or Fleet |
| Cars on an event room | Live cars are a separate Maps follow record. Fleet adapters push. [fleet-live-map-plan](./fleet-live-map-plan.md), [maps-product-plan](./maps-product-plan.md) |
| Events for shifts or ride-alongs | A shift is not a ticket; a ride-along is not a public event |
| Parallel form builder, file library, or mailer | Forms / Media / Email Manager |
| Payments inside Fleet | Checkout, VAT, invoices stay in Payments |
| General CRM or report-builder that copies other packs’ rows | Out of scope |
| Migrating old OS Services Booking rows | Not in this plan |
| Hardcoding legacy group ids | Core ACL only |
| A second stock pack | Resources replaces warehouse |
| Scaffolding Fleet, Support, Resources, Inspection, or Ledger ahead of their wave | Live map. Onboarding slices 1–12 and Documents slices 1–6 are in tree and stay default-off |

## Related

- Action plan: [primeone-action-plan](./primeone-action-plan.md)
- Coverage plan + inventories: [primeone-coverage-plan](./primeone-coverage-plan.md)
- Build specs: [onboarding](./onboarding-build-spec.md) (slices 1–12 in tree), [remaining](./onboarding-remaining-plan.md), [fleet](./fleet-build-spec.md), [documents](./documents-build-spec.md)
- Fleet live GPS (proposed): [fleet-live-map-plan](./fleet-live-map-plan.md), [fleet-live-map-action-plan](./fleet-live-map-action-plan.md), [maps-product-plan](./maps-product-plan.md)
- Live map: [architecture-current](./architecture-current.md)
- Layers: [platform-module-layers](./platform-module-layers.md)
- Review draft: [primeone-for-claude](../../review/primeone-for-claude.txt)
