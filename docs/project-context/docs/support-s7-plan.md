---
kind: plan
last_verified: 2026-12-30
---
# product:support — S7 import plan

**Status:** Open. Wave 8 of [primeone-action-plan](./primeone-action-plan.md). Documents QES D1–D10 are closed on [documents-qes-plan](./documents-qes-plan.md). The Onboarding QES caller slices 1–3 are closed on [onboarding-qes-caller-plan](./onboarding-qes-caller-plan.md). Support S6 is in tree (`defaultEnabled: false`). The five Support comparers are in tree and write nothing. The Support S7 import gate is in tree: import and write for a type are refused while that type’s reconcile has not passed. Slice 2 imports service issues as closed `vehicle_fault` tickets after a real export and a passing `reconcileServiceIssue`. A replay of the same `sourceKey` does not insert a second ticket. Damage, work report, item request, and delay report stay unimported. Slices 3–6 stay blocked until a real export of that type exists. Live map: [architecture-current](./architecture-current.md).  
**Pack plan:** [company-pack-plan](./company-pack-plan.md). **Ownership:** [2026-12-03-company-pack-ownership](./decisions/2026-12-03-company-pack-ownership.md).

**Queue:** This file does not move the ASN 1.0 queue. Support stays `defaultEnabled: false`. PrimeOne packs stay off on that site. Do not change `defaultEnabled` on any PrimeOne pack.

One slice is one chat. The chat ends when that slice’s checks pass: `npm run lint`, the named `test:unit` files, and `npm run check:atomic` when a manifest, schema, or public door changes.

## Already standing

| Topic | Standing |
| --- | --- |
| Pack | `@seraxes/module-support`. Hard `requires`: Forms, Media, Email Manager. `optionalRequires`: Fleet. `defaultEnabled: false`. Door `openTicket` / `listTicketsForSubject` / `listOpenTicketsForUser` / `getHomeSummary`. Tables `sf_support_kinds`, `sf_support_tickets`, `sf_support_entries`. |
| S6 | Public door and shift-change are in tree. Drop accept calls Fleet `cancel`. Handoff accept calls Fleet `reassign`. Reject leaves the shift. Support does not write a Fleet table. |
| Comparers | Service-issue (`reconcileServiceIssue`), damage (`reconcileDamage`), work-report (`reconcileWorkReport`), item-request (`reconcileItemRequest`), and delay-report (`reconcileDelayReport`) compare already-normalized rows and write nothing. Empty export is refused. Nothing is imported. |
| Row keys | Service issue: `sourceKey` + `vehicleKey` + type + note + status (kind `vehicle_fault`). Damage: `sourceKey` + `userKey` + `vehicleKey` + `shiftKey` + date + amount (kind `damage`). Work report: `sourceKey` + `userKey` + note + status (kind `work_problem`). Item request: `sourceKey` + `userKey` + category + item + size + quantity + status (kind `workwear`). Delay report: `sourceKey` + `userKey` + depot + cargoKey + customer + minutes + reason + status (kind `delay_report`). |
| Import | The Support S7 import gate is in tree. Import and write for a type are refused while that type’s reconcile has not passed. Slice 2 imports service issues as closed `vehicle_fault` tickets after a real export and a passing reconcile. Replay of the same `sourceKey` does not insert a second ticket. Damage, work report, item request, and delay report stay unimported. Joomla stays the system of record until that record type’s reconcile passes. |
| Export | Service-issue rows were read from the live PrimeOne database (`prime_primeone_fleet_service_issues` + `_service_issue_files`). Normalize only fields present on that export. Do not invent a Joomla column map. The live dump is not committed. |
| Owner | Support owns the ticket, the thread, and the status. Forms owns answers. Media owns bytes. Resources owns stock. Fleet owns the shift. A delay bonus stays outside Tickets. |
| Enablement | Do not change Support `defaultEnabled`. Do not change `defaultEnabled` on any PrimeOne pack. |
| After cutover | Onboarding 20, 21, 23, and 25 stay after cutover. Fleet routes, clock-in, and the live map stay after cutover. Resources R4 and Inspection I5 stay later. |
| Out of this plan | Fleet booking-week, leave, holiday, rental-company, rental, and home-run import. Shift-change import. A second ticket engine. Turning Support on. |

## Standing choices

These stay unless a later accepted decision changes them.

| Choice | Standing |
| --- | --- |
| System of record | Joomla stays the system of record until that record type’s reconcile passes. |
| Comparer | Each comparer writes nothing. A pass is match on already-normalized rows for that type. |
| Gate | Import and write for a type are refused while that type’s reconcile has not passed. |
| Export | Import waits until a real export of that type exists. |
| Column map | Do not invent a Joomla column map. Normalize only fields present in that real export onto the comparer row keys already in tree. |
| Closed tickets | A later import writes live rows as closed tickets of the matching kind. |
| Identity | `sourceKey` is the identity. A replay of the same key does not insert a second ticket. |
| One type | Each import slice covers one record type. |
| Forms | Answers stay in Forms. Support stores definition id and submission id. |
| Media | Photos and report files stay Media ids. |
| Resources | Item-request import does not write Resources stock. |
| Bonus | Delay-report import does not compute a bonus. |
| Enablement | Do not change `defaultEnabled` on any PrimeOne pack. |
| Out | Invented Joomla columns, import before a real export, import before that type’s reconcile passes, Onboarding 20 / 21 / 23 / 25, Fleet routes / clock-in / live map, Resources R4, Inspection I5. |

## How to run a slice

Paste the start prompt for that slice. Stay on that slice. Do not start the next slice in the same chat.

Every slice:

1. Copy the nearest finished path: the five Support comparers, and Documents D6 `importCompanyContractRows` / `writeCompanyContractRows` in `company-contract-reconcile.ts`. Do not invent a second comparer, a second ticket store, or a Joomla column map.
2. Comparers keep writing nothing. The gate refuses import and write while that type’s reconcile has not passed.
3. Pure rules live in files that do not import `db`. Register each new test file on `test:unit`.
4. Manifest, schema, or public-door edits: `npm run modules:generate` if the manifest changed, then `npm run check:atomic`. Do not hand-edit `src/generated`.
5. Schema edits: owner-module `ADD COLUMN` on `sf_support_*` only, and only when a later import slice needs a stored `sourceKey`. `npm run db:migrate` on a schema slice.
6. `npm run lint` must pass. Stop if a check fails. Do not weaken a check to pass it.
7. Do not change `defaultEnabled` on any PrimeOne pack. Do not import rows until a real export of that type exists and that type’s reconcile passes.
8. Slice 1 adds the import gate only. It writes nothing. It does not import rows.
9. Slices 2–6 stay blocked until a real export of that type exists. If that export is missing, stop and write nothing.

Shared start prompt (N is the slice number):

```
Build only slice N of docs/project-context/docs/support-s7-plan.md.
Do not start the next slice.
Stay on product:support S7.
Comparers already write nothing. Nothing is imported.
Joomla stays the system of record until that record type’s reconcile passes.
Do not invent a Joomla column map.
Do not import until a real export exists and that type’s reconcile passes.
Do not change defaultEnabled on any PrimeOne pack.
Onboarding 20, 21, 23, and 25 stay after cutover.
Fleet routes, clock-in, and the live map stay after cutover.
Resources R4 and Inspection I5 stay later.
Add the success-path and failure-path tests named in the slice, and register them in test:unit.
Run npm run lint and the checks the slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

## Slices

```mermaid
flowchart LR
  S1[1 import gate]
  S2[2 service issues]
  S3[3 damages]
  S4[4 work reports]
  S5[5 item requests]
  S6[6 delay reports]
  S1 --> S2 --> S3 --> S4 --> S5 --> S6
```

### 1 — Import gate: refuse write while reconcile has not passed

Add the Support S7 import gate. Copy Documents D6: import and write for a type are refused while that type’s reconcile has not passed. Cover the five types already compared: service issue, damage, work report, item request, and delay report. The existing comparers keep writing nothing. This slice writes nothing. Even after a matching reconcile, this slice still writes nothing (`import is not started`). An empty export refuses. A missing reconcile result leaves Joomla as the system of record. Do not import rows. Do not invent a Joomla column map. Do not start slice 2. Do not change `defaultEnabled`.

- Success: after a matching reconcile for a type, import and write still write nothing in this slice.
- Failure: import or write is refused while that type’s reconcile has not passed. An empty export refuses. Tickets stay unchanged. Joomla remains the system of record.

Checks: `npm run lint`, the new import-gate tests on `test:unit`.

Start prompt:

```
Build only slice 1 of docs/project-context/docs/support-s7-plan.md.
Do not start the next slice.
Add only the Support S7 import gate: refuse write while reconcile has not passed.
Cover service issue, damage, work report, item request, and delay report.
Comparers already write nothing. This slice writes nothing. Do not import rows.
Do not invent a Joomla column map.
Joomla stays the system of record until that record type’s reconcile passes.
Do not change defaultEnabled on any PrimeOne pack. Do not start slice 2.
Success: after a matching reconcile, import and write still write nothing in this slice.
Failure: import or write is refused while that type’s reconcile has not passed. An empty export refuses. Tickets stay unchanged.
Register the new tests in test:unit. Run npm run lint and those tests.
Stop if a check fails. Do not weaken a check to pass it.
```

### 2 — Service-issue import as closed `vehicle_fault` tickets

Stay blocked until a real service-issue export exists. Run `reconcileServiceIssue` on already-normalized rows from that export. Import only after that reconcile passes. Write closed tickets of kind `vehicle_fault`. Store answers through Forms. Photos stay Media ids. `sourceKey` is the identity; a replay does not insert a second ticket. Normalize only fields present in that real export onto the comparer row keys already in tree. Do not invent a Joomla column map. Do not import another type. If no real export exists, stop and write nothing. Joomla stays the system of record until this type’s reconcile passes. Do not start slice 3. Do not change `defaultEnabled`.

- Success: after a real service-issue export exists and `reconcileServiceIssue` passes, those rows import as closed `vehicle_fault` tickets. A replay of the same `sourceKey` does not insert a second ticket.
- Failure: no real export, or reconcile has not passed, writes nothing. Joomla remains the system of record.

Checks: `npm run lint`, the new service-issue import tests on `test:unit`, `npm run check:atomic` if a public door or schema changed, `npm run db:migrate` on a schema slice.

Start prompt:

```
Build only slice 2 of docs/project-context/docs/support-s7-plan.md.
Do not start the next slice.
Import service issues as closed vehicle_fault tickets only after a real export exists and reconcileServiceIssue passes.
If no real export exists, stop and write nothing.
Do not invent a Joomla column map. Normalize only fields present in that real export.
Joomla stays the system of record until that record type’s reconcile passes.
Do not import another type. Do not change defaultEnabled on any PrimeOne pack. Do not start slice 3.
Success: after a real export and a passing reconcile, those rows import as closed vehicle_fault tickets; a replay does not insert a second ticket.
Failure: no real export, or reconcile has not passed, writes nothing.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

### 3 — Damage import as closed `damage` tickets

Stay blocked until a real damage export exists. Run `reconcileDamage` on already-normalized rows from that export. Import only after that reconcile passes. Write closed tickets of kind `damage`. Store answers through Forms. Report and photo files stay Media ids. `sourceKey` is the identity; a replay does not insert a second ticket. Normalize only fields present in that real export onto the comparer row keys already in tree. Do not invent a Joomla column map. Do not parse money beyond the comparer amount key already in tree. Do not import another type. If no real export exists, stop and write nothing. Joomla stays the system of record until this type’s reconcile passes. Do not start slice 4. Do not change `defaultEnabled`.

- Success: after a real damage export exists and `reconcileDamage` passes, those rows import as closed `damage` tickets. A replay of the same `sourceKey` does not insert a second ticket.
- Failure: no real export, or reconcile has not passed, writes nothing. Joomla remains the system of record.

Checks: `npm run lint`, the new damage import tests on `test:unit`, `npm run check:atomic` if a public door or schema changed, `npm run db:migrate` on a schema slice.

Start prompt:

```
Build only slice 3 of docs/project-context/docs/support-s7-plan.md.
Do not start the next slice.
Import damages as closed damage tickets only after a real export exists and reconcileDamage passes.
If no real export exists, stop and write nothing.
Do not invent a Joomla column map. Normalize only fields present in that real export.
Joomla stays the system of record until that record type’s reconcile passes.
Do not import another type. Do not change defaultEnabled on any PrimeOne pack. Do not start slice 4.
Success: after a real export and a passing reconcile, those rows import as closed damage tickets; a replay does not insert a second ticket.
Failure: no real export, or reconcile has not passed, writes nothing.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

### 4 — Work-report import as closed `work_problem` tickets

Stay blocked until a real work-report export exists. Run `reconcileWorkReport` on already-normalized rows from that export. Import only after that reconcile passes. Write closed tickets of kind `work_problem`. Store answers through Forms. Photos stay Media ids. There is no vehicle on this kind. `sourceKey` is the identity; a replay does not insert a second ticket. Normalize only fields present in that real export onto the comparer row keys already in tree. Do not invent a Joomla column map. Do not import another type. If no real export exists, stop and write nothing. Joomla stays the system of record until this type’s reconcile passes. Do not start slice 5. Do not change `defaultEnabled`.

- Success: after a real work-report export exists and `reconcileWorkReport` passes, those rows import as closed `work_problem` tickets. A replay of the same `sourceKey` does not insert a second ticket.
- Failure: no real export, or reconcile has not passed, writes nothing. Joomla remains the system of record.

Checks: `npm run lint`, the new work-report import tests on `test:unit`, `npm run check:atomic` if a public door or schema changed, `npm run db:migrate` on a schema slice.

Start prompt:

```
Build only slice 4 of docs/project-context/docs/support-s7-plan.md.
Do not start the next slice.
Import work reports as closed work_problem tickets only after a real export exists and reconcileWorkReport passes.
If no real export exists, stop and write nothing.
Do not invent a Joomla column map. Normalize only fields present in that real export.
Joomla stays the system of record until that record type’s reconcile passes.
Do not import another type. Do not change defaultEnabled on any PrimeOne pack. Do not start slice 5.
Success: after a real export and a passing reconcile, those rows import as closed work_problem tickets; a replay does not insert a second ticket.
Failure: no real export, or reconcile has not passed, writes nothing.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

### 5 — Item-request import as closed `workwear` tickets

Stay blocked until a real item-request export exists. Run `reconcileItemRequest` on already-normalized rows from that export. Import only after that reconcile passes. Write closed tickets of kind `workwear`. Store answers through Forms. Stock stays in Resources; this slice does not write Resources stock. `sourceKey` is the identity; a replay does not insert a second ticket. Normalize only fields present in that real export onto the comparer row keys already in tree. Do not invent a Joomla column map. Do not import another type. If no real export exists, stop and write nothing. Joomla stays the system of record until this type’s reconcile passes. Do not start slice 6. Do not change `defaultEnabled`. Resources R4 stays later.

- Success: after a real item-request export exists and `reconcileItemRequest` passes, those rows import as closed `workwear` tickets. A replay of the same `sourceKey` does not insert a second ticket. Resources stock stays unchanged.
- Failure: no real export, or reconcile has not passed, writes nothing. Joomla remains the system of record.

Checks: `npm run lint`, the new item-request import tests on `test:unit`, `npm run check:atomic` if a public door or schema changed, `npm run db:migrate` on a schema slice.

Start prompt:

```
Build only slice 5 of docs/project-context/docs/support-s7-plan.md.
Do not start the next slice.
Import item requests as closed workwear tickets only after a real export exists and reconcileItemRequest passes.
If no real export exists, stop and write nothing.
Do not invent a Joomla column map. Normalize only fields present in that real export.
Do not write Resources stock. Resources R4 stays later.
Joomla stays the system of record until that record type’s reconcile passes.
Do not import another type. Do not change defaultEnabled on any PrimeOne pack. Do not start slice 6.
Success: after a real export and a passing reconcile, those rows import as closed workwear tickets; a replay does not insert a second ticket; Resources stock stays unchanged.
Failure: no real export, or reconcile has not passed, writes nothing.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

### 6 — Delay-report import as closed `delay_report` tickets

Stay blocked until a real delay-report export exists. Run `reconcileDelayReport` on already-normalized rows from that export. Import only after that reconcile passes. Write closed tickets of kind `delay_report`. Store answers through Forms. A bonus stays outside Tickets. `sourceKey` is the identity; a replay does not insert a second ticket. Normalize only fields present in that real export onto the comparer row keys already in tree. Do not invent a Joomla column map. Do not import another type. If no real export exists, stop and write nothing. Joomla stays the system of record until this type’s reconcile passes. Do not change `defaultEnabled`.

- Success: after a real delay-report export exists and `reconcileDelayReport` passes, those rows import as closed `delay_report` tickets. A replay of the same `sourceKey` does not insert a second ticket. No bonus is computed.
- Failure: no real export, or reconcile has not passed, writes nothing. Joomla remains the system of record.

Checks: `npm run lint`, the new delay-report import tests on `test:unit`, `npm run check:atomic` if a public door or schema changed, `npm run db:migrate` on a schema slice.

Start prompt:

```
Build only slice 6 of docs/project-context/docs/support-s7-plan.md.
Do not start the next slice.
Import delay reports as closed delay_report tickets only after a real export exists and reconcileDelayReport passes.
If no real export exists, stop and write nothing.
Do not invent a Joomla column map. Normalize only fields present in that real export.
Do not compute a bonus.
Joomla stays the system of record until that record type’s reconcile passes.
Do not import another type. Do not change defaultEnabled on any PrimeOne pack.
Success: after a real export and a passing reconcile, those rows import as closed delay_report tickets; a replay does not insert a second ticket; no bonus is computed.
Failure: no real export, or reconcile has not passed, writes nothing.
Register the new tests in test:unit. Run npm run lint and the checks this slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

## Related

- Action plan: [primeone-action-plan](./primeone-action-plan.md)
- Pack plan: [company-pack-plan](./company-pack-plan.md)
- Documents QES (closed): [documents-qes-plan](./documents-qes-plan.md)
- Onboarding QES caller (closed): [onboarding-qes-caller-plan](./onboarding-qes-caller-plan.md)
- Ownership: [2026-12-03-company-pack-ownership](./decisions/2026-12-03-company-pack-ownership.md)
- Live map: [architecture-current](./architecture-current.md)
- Owner README: `src/modules/support/README.md`
