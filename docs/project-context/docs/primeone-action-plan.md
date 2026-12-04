---
kind: plan
last_verified: 2026-12-04
---
# PrimeOne — action plan

This file is the order. The live rules stay in the pack files: [onboarding-remaining-plan](./onboarding-remaining-plan.md), [fleet-build-spec](./fleet-build-spec.md), [fleet-pack-plan](./fleet-pack-plan.md), [documents-build-spec](./documents-build-spec.md), [company-pack-plan](./company-pack-plan.md). Ownership: [2026-12-03-company-pack-ownership](./decisions/2026-12-03-company-pack-ownership.md).

Nothing below starts until everything related to Airsoft Nexus is done. InspecTra may use Inspection I1–I4 earlier. One slice is one chat.

## Current state

| Pack | Code | Next |
| --- | --- | --- |
| `product:onboarding` | Slices 1–12 in tree. `defaultEnabled: false`. | Wave 1 |
| `product:documents` | Slices 1–5 in tree. `defaultEnabled: false`. Company contract is not built. | Wave 2 |
| `product:fleet` | Not scaffolded. | Wave 3, then wave 5 |
| `product:support` | Not scaffolded. | Wave 4 |
| `product:resources` | Not scaffolded. Replaces warehouse. | Wave 6 |
| `product:inspection` | Not scaffolded. | InspecTra track, then after cutover |
| `product:ledger` | Not scaffolded. | After cutover |
| `product:scan` | Plan only. | Stays parked |
| `product:warehouse` | Superseded. Do not scaffold. | — |
| Company home, Leaving | Not built. | Wave 7 |

## May start with InspecTra

Inspection I1–I4. Fleet is not a require. Detail: [company-pack-plan](./company-pack-plan.md).

## Waves

| Wave | Work |
| --- | --- |
| 1 | Onboarding 26, 27, 13, 28, 14–19, 29, 22, 24, 30. Do 26 and 27 before Fleet. Do 13 before 14 and 28. Do 28 before 15 and 30. Do 17 before 18, and 18 before 19. Slice 29 follows 28. |
| 2 | Documents slice 6, the company contract. After Onboarding 17 and 28. Onboarding calls the door. |
| 3 | Fleet 1–2. Then Onboarding 31, the station list. |
| 4 | Support S1–S6. Accepting a drop calls Fleet `cancel`. Accepting a handoff calls Fleet `reassign`. |
| 5 | Fleet 3: leave, holidays, rentals, home-run. |
| 6 | Resources R1–R3. |
| 7 | Company home and Leaving. Neither stores a row. |
| 8 | Imports, one record type at a time, after that export matches. |

## After cutover

Onboarding 20, 21, 23, 25. Inspection I5. Fleet routes, clock-in, and the live map, only if a live source exists. Resources R4–R5. Ledger when a second money caller needs it.

## Do not build

`product:warehouse`. A ticket thread, a stock quantity, or a checklist run inside Fleet. A second form builder, file library, or mailer. The DocuSign envelope as the company contract.
