---
kind: plan
last_verified: 2026-12-04
---
# product:onboarding — remaining plan

Slices 1–12 are in tree. Slices 26, 27, 13, 28, 14, 15, 16, 17, 18, 19, 29, 22, 24, 30, and 31 are done. These slices are wave 1 of [primeone-action-plan](./primeone-action-plan.md). Onboarding continues now, beside Social polish. Social polish continues. PrimeOne is likely to go live first. Onboarding overlaps little with Airsoft Nexus. Live map: [architecture-current](./architecture-current.md). Pack plan: [onboarding-pack-plan](./onboarding-pack-plan.md). Done slices: [onboarding-build-spec](./onboarding-build-spec.md).

One slice is one chat. The chat ends when that slice’s checks pass: `npm run lint`, the new `test:unit` files, and `npm run check:atomic` when a manifest, schema, or public door changes.

## Already standing

| Topic | Standing |
| --- | --- |
| Status catalog | `sf_onboarding_statuses`. One current status on the identity facts. Phase, display label, action chip, next-step message, optional `pageId`, bookable, one Forms definition id, who may edit (`driver` / `manager` / `both`, default `both`), required field keys, step colour, and `waitsForRequiredIcons`. Approval marks live in `sf_onboarding_required_approvals` (user id + field key, who approved, when — no copied value). Unlock edges live in `sf_onboarding_status_unlocks` (`fromStatusId`, `toStatusId`); open parallel steps live in `sf_onboarding_open_steps` (`userId`, `statusId`). PrimeOne line is seeded for missing keys only (`recruiting` → `contact_made` → `exam_booking` → `trial` → `contract` → `active`); existing `recruiting` / `active` rows are not rewritten. |
| Driver home | Particle `driver-home` and `/account/onboarding` show the label (with step colour), action chip, next-step text, tiles, and required icons (empty / submitted / approved) with a progress count from statuses flagged `waitsForRequiredIcons`. When the status has a form and who-may-edit allows the viewer, the home also renders that form. `pageId` is stored and not rendered. |
| Apply | `/onboarding/apply` uses the recruiting status’s Forms definition. Submit creates the Core user (invite path), stores the submission through Forms for that user id, projects mapped phone / driver code / station from Onboarding settings field keys, signs the person in, and opens the driver home. A signed-in visitor goes to the home. Staff invite stays name/email/phone. |
| Person card | Main step, open steps, valid-until, events, notes, follow-up, calls, mail log. Forms answers for the main step, each other open step that has a form, and each event type’s form: each field shows filled or missing; a file shows the Media id. The slice 16 editor stays on the main step only. No answer columns on `sf_onboarding_*`. |
| Workers table | Person, main step, event stack (kind + eventDate), latest note body, latest mail-log subject. Filters: step (`statusId`), event type (`eventKind`), event day (`eventDay`), to-do tag (`todoTagId`). Empty filter hides nobody. |
| Mail | Template ids and starters exist. The event card fills, edits, sends, and copies one confirmation message. The mail log stores the filled text. The template is unchanged. |
| Admin chrome | Open. Every admin page matches Events, Layouts, and Page Settings: buttons, cards, fields, and bottom-right card actions. Apply and the driver home take color from the active skin and use shared public buttons. No second admin skin. |
| Answers | Forms owns `sf_forms` and `sf_form_submissions` (`userId`, `definitionId`, `payload`). `listLatestFormSubmissionForUser`, `updateLatestFormSubmissionForUser`, and `createFormSubmissionForUser` are on `@/modules/forms/api.server` (newest row / in-place update / insert for a known user id; not admin-gated). `listFormSubmissions` stays admin-wide. Training points use definition `onboarding-training-points`; the report keeps the submission id and an empty checklist column. Staff-set event requested dates map onto the event type’s `dateFieldNames` on that definition; an empty resubmit keeps those dates; the event row keeps confirmed day, outcome, trainer, and depot. |

## Rule for these slices

Forms builds the collector and stores the answers. Onboarding shows and manages those answers for a person: filled, missing, who may edit, and approval of a required item. Onboarding does not copy the payload into its own columns. It stores a definition id, and from slice 17 an approval mark. Phone, driver code, and station id are still projected onto identity facts when the mapped fields are present. A file value stays a Media id.

Staff bypass stays additive. App admin and `admin.onboarding` edit may do what the owner may do.

## Out of this plan

These live screens are not Onboarding records. Onboarding may show a tile that opens them after the person is active. It does not store the request, the fault, or the delay.

| Live screen | Record | Owner |
| --- | --- | --- |
| Kérelmek — workwear (polo, pullover, vest, coat, size) | Request, then a handover. Status labels sit on the five Support statuses. Stock movement is Resources. | Support, then Resources. [company-pack-plan](./company-pack-plan.md) |
| Kérelmek — shift drop or handoff | A Support ticket. Accepting a drop calls Fleet `cancel`. Accepting a handoff calls Fleet `reassign`. Reject leaves the shift. | Support for the ticket. Fleet for the shift |
| Bejelentés — vehicle fault, company obstacle | Fault / work report. Photos are Media ids | Support |
| Késésbejelentő — depot, cargo id, minutes, reason | Tour delay. Bonus math stays in Ledger, later. | Support |

Also out: scaffolding Fleet, a Core fact-map port, and a second form builder or mail editor inside Onboarding. Slice 31 (Fleet station read) is done after Fleet slice 2.

## Slices

| # | Slice | Done when |
| --- | --- | --- |
| 26 | Done. Bookable is the status flag only. `isOnboardingUserBookable(userId)` has no vehicle-access argument. Seeded `active` stays on. Fleet checks access itself. | Flag on is true. Flag off is false. A missing person is false |
| 27 | Done. Driver code is 4–6 digits, unique. Empty clears it. A shorter, longer, or non-digit value is refused. Uniqueness stays on save (`sf_onboarding_identity_driver_code_uidx`); the same person may keep their code. | `1234` is kept. `123`, `abc123`, and `1234567` are refused. Blank clears to null |
| 13 | Done. Forms read. `listLatestFormSubmissionForUser(userId, definitionId)` on `@/modules/forms/api.server`. Newest row for that pair. Empty user, empty definition, or no row returns null. A different user’s row is not returned. Not behind `requireFormsAdmin`. No `'use client'` caller. | Success: the matching user’s newest payload. Failure: another user’s submission is hidden. Lint, `test:unit`, `check:atomic` |
| 28 | Done. Forms edit. `updateLatestFormSubmissionForUser(userId, definitionId, payload)` on `@/modules/forms/api.server`. Updates that latest row in place. Older rows stay. Empty user, unknown definition, or no latest row writes nothing. File replace keeps the prior Media id on `${name}__history`. Not behind `requireFormsAdmin`. No `'use client'` caller. | A replaced file keeps history. A second user cannot update the first user’s row |
| 14 | Done. Person card reads that door for the current status form and each event type’s form. Each field shows filled or missing. A file is the Media id. Older submissions stay in Forms. No answer columns on `sf_onboarding_*`. | A filled field shows filled. An empty payload shows missing. A status with no definition id shows no form |
| 15 | Done. Apply uses the recruiting status’s Forms definition. Submit creates the Core user, stores the submission through Forms, signs the person in, and opens the driver home. A signed-in visitor goes to the home. Phone, driver code, and station project onto identity facts from field keys stored in Onboarding settings. | Pack off creates no user. Missing email on the form is refused. A second apply for an existing email does not create a second user |
| 16 | Done. Who may edit is stored on the status: `driver`, `manager`, or `both` (default `both`). The driver home renders that form only when the viewer is allowed. The person card edit follows the same rule. App admin and `admin.onboarding` edit bypass. Forms owns the submission. | A driver is refused on a manager-only form. A manager is refused on a driver-only form. App admin is allowed |
| 17 | Done. Required icons. The status stores the field keys that count, plus a colour for the step. Submitted is a non-empty Forms value. Approved is an Onboarding mark (`userId`, field key) with no copied value. The home shows empty, submitted, or approved, and the progress count. A status flagged `waitsForRequiredIcons` (the contract step) cannot become the main step until every listed icon is approved. | Empty is not approved. Approving one icon does not approve the others. The contract move is refused while an icon is not approved, and allowed when all are |
| 18 | Done. Unlock graph. `sf_onboarding_status_unlocks` (`fromStatusId`, `toStatusId`). One main step stays on the identity facts. Entering a step adds that step and its unlock targets to `sf_onboarding_open_steps`. Open steps stay open. The person card lists the main step and the open steps, each with its form from slice 14. A self-edge and an unknown status are refused. Staff still move the main step. | An unlock opens the target and leaves the previous step open. A self-edge is refused. Deleting a status used by an edge is refused |
| 19 | Done. PrimeOne seed, only for missing keys. Reuse `recruiting` as sign-up and `active` as active. Add `contact_made`, `exam_booking`, `trial`, and `contract` when absent. Edges: recruiting → contact made → exam booking → trial → contract → active. `contract` waits for required icons. Do not copy Joomla group ids or RSForm ids. | Re-running the seed does not duplicate keys or edges. Existing `active` and `recruiting` rows stay |
| 20 | Page above the particle. `pageId` loads through `loadModuleDoor('pages-api-server')` → `findPageById`. Pages owns the article. Pages off, an empty id, or a missing page leaves the particle as it is today. Add `optionalRequires: product:pages`. | A stored page id renders that page above the home. An empty id renders the home alone |
| 21 | Account menu. When Onboarding is on and the person has a status, the Core account menu shows that status label and its colour from slice 17. It loads `onboarding-api-server`. No static Core → Onboarding import. Pack off or no status → menu unchanged. | A status colour shows for that person. Pack off shows no step |
| 22 | Done. Workers table. Columns: person, main step, event stack, notes, log. Filters: step (already there), event type, event day, and to-do tags. | A to-do tag filter hides a person without that tag. Event day matches the event date. The log column shows the latest mail-log subject |
| 23 | Live rows. After a successful invite or apply, publish on Core RealtimePort channel `onboarding:workers`. The workers table refreshes on that event. Publish failure is logged and does not roll back the user. Realtime off → the table still loads on navigation. | A published event refreshes the list. A thrown publish leaves the new user in place |
| 24 | Done. Confirmation send. The event card fills the type’s Email Manager starter with depot, date, time, address, and trainer. Staff may edit that one message, send it with `emitEmailTrigger`, or copy it. The mail log stores the filled text. The template is unchanged. | Send writes a mail log and does not change the template. An event type with no template id is refused |
| 25 | Outcome action. A result may optionally advance the main step. No action is the default, and a result with no action does not move the step. The contract wait from slice 17 still applies. | `passed` with no action leaves the status. `passed` with an advance action moves the main step. The same action is refused while required icons are open |
| 29 | Done. Training points are a Forms definition (`onboarding-training-points`, Onboarding category). The report keeps trainee, instructor, rounds, drove, passed, and the submission id. Saves store an empty checklist column; points live in the Forms submission. | A saved point is in the submission. The report row has no copy of the point text |
| 30 | Done. Event dates. Staff-set requested dates are written onto the latest submission through the Forms door (`createFormSubmissionForUser` / `updateLatestFormSubmissionForUser`). The event row keeps confirmed day, outcome, trainer, and depot. An empty resubmit keeps staff-set dates in the payload sent to the door. | An empty resubmit leaves the staff-set date. The outcome stays on the event |
| 31 | Done. Stations. The picker reads `listStations({ publishedOnly: true })` on `@/modules/fleet/api.server` through `loadModuleDoor('fleet-api')` in server `listStations` / `listOnboardingStations` (no static advanced→advanced import; no client Fleet import). Fleet on → published Fleet stations only (`{ id, label }` from shortName / title / id; keep sortOrder; no depot rows even when empty). Fleet off (`disabled`) or missing door → Onboarding depot catalog. Thrown Fleet call → empty list (logged; no depot fallback). Depot settings editor stays as catalog only while Fleet is off. `sf_onboarding_depots` is not deleted. No Fleet store/schema import. Apply still projects station id from the mapped Forms field. | Fleet on: a published Fleet station appears and an Onboarding-only depot does not. Fleet on empty stays empty. Unpublished left out. Fleet off: depot list still loads (missing → empty). Thrown Fleet call → empty |

## Checks

- Slices 13, 28, and 15 (`createFormSubmissionForUser`) are the Forms door edits. Later slices call `@/modules/forms/api` / `api.server`.
- Slice 20 is the only slice that adds `optionalRequires` for Pages. Slice 31 uses the existing `optionalRequires: product:fleet` (already on the manifest).
- Slice 21 is the only slice that edits the Core account menu, and only through `loadModuleDoor`.
- Schema slices (17, 18, 29) are owner-module `ADD COLUMN` or new `sf_onboarding_*` tables. No Forms or Pages table changes. Slice 29 stops writing checklist answers on the report.
- Do 26 and 27 before Fleet. Do 13 before 14 and 28. Do 28 before 15, 30, and the contract correction in Documents slice 6. Do 17 before 18, and 18 before 19. Slices 20–24 can follow 16 in any order. Slice 25 is after 19. Slice 29 follows 28. Slice 31 follows Fleet slice 2.
