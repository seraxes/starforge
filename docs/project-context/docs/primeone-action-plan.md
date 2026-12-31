---
kind: plan
last_verified: 2026-12-30
---
# PrimeOne — action plan

This file is the order. The live rules stay in the pack files: [onboarding-remaining-plan](./onboarding-remaining-plan.md), [fleet-build-spec](./fleet-build-spec.md), [fleet-pack-plan](./fleet-pack-plan.md), [documents-build-spec](./documents-build-spec.md), [documents-qes-plan](./documents-qes-plan.md), [onboarding-qes-caller-plan](./onboarding-qes-caller-plan.md), [company-pack-plan](./company-pack-plan.md), [support-s7-plan](./support-s7-plan.md). Ownership: [2026-12-03-company-pack-ownership](./decisions/2026-12-03-company-pack-ownership.md).

Onboarding wave 1 starts now, beside Social polish. Social polish continues. PrimeOne is likely to go live first. Onboarding and the PrimeOne packs overlap little with Airsoft Nexus. PrimeOne is the low-traffic site used to find Starforge bugs. The waves below are the PrimeOne order only. InspecTra may use Inspection I1–I4 on its own track. One slice is one chat.

## Current state

| Pack | Code | Next |
| --- | --- | --- |
| `product:onboarding` | Slices 1–12 in tree. `defaultEnabled: false`. | Wave 1 |
| `product:documents` | Slices 1–6 in tree. `defaultEnabled: false`. Slice 6 company contract is in tree. QES D1–D10 are closed: [documents-qes-plan](./documents-qes-plan.md). Onboarding caller slices 1–3 are closed: [onboarding-qes-caller-plan](./onboarding-qes-caller-plan.md). | Wave 3 |
| `product:fleet` | Slice 3 in tree. `defaultEnabled: false`. Leave, holidays, rentals, home-run. Booking-week, leave, holiday, rental-company, rental, and home-run comparers in tree; write nothing. Nothing imported. Support service-issue comparer in tree; writes nothing. Nothing imported. Damage comparer in tree; writes nothing. Nothing imported. Work-report comparer in tree; writes nothing. Nothing imported. Item-request comparer in tree (`reconcileItemRequest`); writes nothing. Nothing imported. Delay-report comparer in tree (`reconcileDelayReport`); writes nothing. Nothing imported. Routes not started. | Wave 5 done (slice 3); routes later |
| `product:support` | S6 public door + shift-change in tree. `defaultEnabled: false`. Door live; drop accept → Fleet cancel; handoff accept → Fleet reassign; reject leaves the shift. `optionalRequires`: Fleet. Service-issue comparer in tree; writes nothing. Nothing imported. Damage comparer in tree; writes nothing. Nothing imported. Work-report comparer in tree; writes nothing. Nothing imported. Item-request comparer in tree (`reconcileItemRequest`); writes nothing. Nothing imported. Delay-report comparer in tree (`reconcileDelayReport`); writes nothing. Nothing imported. S7 import gate in tree; service-issue import writes closed `vehicle_fault` tickets. Plan: [support-s7-plan](./support-s7-plan.md). | Wave 8 (S7) |
| `product:resources` | R3 in tree (`defaultEnabled: false`). Handover protocol through Documents; Documents off still issues. Warehouse not scaffolded. R4 not started. | Wave 6 done (R1–R3); R4–R5 later |
| `product:inspection` | I4 in tree. `defaultEnabled: false`. Templates, items, and runs (`sf_inspection_templates`, `sf_inspection_items`, `sf_inspection_runs`, `sf_inspection_results`). Door `inspection-api` (`listRunsForSubject` / `getHomeSummary`). I5 not started. | InspecTra track done through I4; after cutover (I5) |
| `product:ledger` | Not scaffolded. | After cutover |
| `product:scan` | Plan only. | Stays parked |
| `product:warehouse` | Superseded. Do not scaffold. | — |
| Company home, Leaving | Company home and Leaving in tree (`/admin/company`, `/admin/company/leaving`). Both store nothing. Imports not started. | Wave 7 done |

## May start with InspecTra

Inspection I1–I4. Fleet is not a require. Detail: [company-pack-plan](./company-pack-plan.md).

## Waves

| Wave | Work |
| --- | --- |
| 1 | Onboarding 26, 27, 13, 28, 14–19, 29, 22, 24, 30. Do 26 and 27 before Fleet. Do 13 before 14 and 28. Do 28 before 15 and 30. Do 17 before 18, and 18 before 19. Slice 29 follows 28. |
| 2 | Documents slice 6, the company contract — in tree. QES D1–D10 are closed on [documents-qes-plan](./documents-qes-plan.md). Onboarding caller slices 1–3 are closed on [onboarding-qes-caller-plan](./onboarding-qes-caller-plan.md). Joomla stays the system of record until that record type’s reconcile passes. |
| 3 | Fleet 1–2. Then Onboarding 31, the station list — done (picker reads Fleet when that door is on; depot list only while Fleet is off). |
| 4 | Support S1–S6. Accepting a drop calls Fleet `cancel`. Accepting a handoff calls Fleet `reassign`. |
| 5 | Fleet 3: leave, holidays, rentals, home-run. |
| 6 | Resources R1–R3. |
| 7 | Company home and Leaving in tree (`/admin/company`, `/admin/company/leaving`; both store nothing). Imports not started. Driver-home tiles "My requests" and "My items" are seeded for the active status, insert-if-missing. |
| 8 | Booking-week, leave, holiday, rental-company, rental, and home-run comparers in tree. They write nothing. Nothing imported. The Support service-issue comparer is in tree; it writes nothing. Nothing was imported. The damage comparer is in tree (`reconcileDamage`); it writes nothing. Nothing was imported. The work-report comparer is in tree (`reconcileWorkReport`); it writes nothing. Nothing was imported. The item-request comparer is in tree (`reconcileItemRequest`); it writes nothing. Nothing was imported. The delay-report comparer is in tree (`reconcileDelayReport`); it writes nothing. Nothing was imported. The Support S7 import gate is in tree: import and write for a type are refused while that type’s reconcile has not passed. Service-issue import is in tree: after a real export and a passing `reconcileServiceIssue`, those rows import as closed `vehicle_fault` tickets; a replay does not insert a second ticket. Damage, work report, item request, and delay report stay unimported. Plan: [support-s7-plan](./support-s7-plan.md). Do not invent a Joomla column map. Do not import until a real export exists and that type’s reconcile passes. |

## Admin chrome

Onboarding admin chrome matches Events (workers, person card, statuses, settings, training). Fleet admin chrome matches Events (stations, vehicles, shifts, leave, holidays, rentals, home-run). Support admin chrome matches Events (inbox, delay desk, kinds, ticket page). Public Onboarding skin uses the active skin tokens (apply + driver home via `onboarding.css` / `manifest.styles`). Public Requests uses the active skin tokens (`support.css` / `manifest.styles`). The Onboarding, Fleet, and Support chrome pass is done. S7 import gate is in tree; row import is not started ([support-s7-plan](./support-s7-plan.md)). Shared shell: Events / Layouts / Page Settings (`sf-ui-design.mdc`); public color from the active skin (`sf-skin-colors.mdc`). This does not add a pack and does not wait for a later wave.

## After cutover

Onboarding 20, 21, 23, 25. Inspection I5. Fleet routes, clock-in, and the live map, only if a live source exists. Resources R4–R5. Ledger when a second money caller needs it.

## Do not build

`product:warehouse`. A ticket thread, a stock quantity, or a checklist run inside Fleet. A second form builder, file library, or mailer. The DocuSign envelope as the company contract.
