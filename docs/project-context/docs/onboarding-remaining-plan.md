---
kind: plan
last_verified: 2026-12-04
---
# product:onboarding — remaining plan

Slices 1–12 are in tree. These slices are wave 1 of [primeone-action-plan](./primeone-action-plan.md). Do not start them until the live map moves PrimeOne off the Airsoft Nexus wait. They do not move the Active queue. Live map: [architecture-current](./architecture-current.md). Pack plan: [onboarding-pack-plan](./onboarding-pack-plan.md). Done slices: [onboarding-build-spec](./onboarding-build-spec.md).

One slice is one chat. The chat ends when that slice’s checks pass: `npm run lint`, the new `test:unit` files, and `npm run check:atomic` when a manifest, schema, or public door changes.

## Already standing

| Topic | Standing |
| --- | --- |
| Status catalog | `sf_onboarding_statuses`. One current status on the identity facts. Phase, display label, action chip, next-step message, optional `pageId`, bookable, one Forms definition id. |
| Driver home | Particle `driver-home` and `/account/onboarding` show the label, action chip, next-step text, and tiles. `pageId` is stored and not rendered. |
| Apply | `/onboarding/apply` is Onboarding’s own name, email, and phone form. It creates a Core user and sends set-password mail. It does not sign the person in. |
| Person card | Status, valid-until, events, notes, follow-up, calls, mail log. No Forms answers. |
| Workers table | Person, status, phone, event count, note count. Filter is status only. |
| Mail | Template ids and starters exist. The event card sets an outcome. It does not fill and send a confirmation. |
| Answers | Forms owns `sf_forms` and `sf_form_submissions` (`userId`, `definitionId`, `payload`). `listFormSubmissions` is admin-wide and has no user filter. It is not on `@/modules/forms/api`. |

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

Also out: scaffolding Fleet, a Core fact-map port, and a second form builder or mail editor inside Onboarding. Slice 31 is the Fleet station read, and it waits until Fleet slice 2 exists.

## Slices

| # | Slice | Done when |
| --- | --- | --- |
| 26 | Bookable is the status flag only. `isOnboardingUserBookable(userId)` drops the vehicle-access argument. Seeded `active` stays on. Fleet checks access itself. | Flag on is true. Flag off is false. A missing person is false |
| 27 | Driver code is 4–6 digits, unique. Empty clears it. A shorter, longer, or non-digit value is refused. | `1234` is kept. `123` and `abc123` are refused |
| 13 | Forms read. `listLatestFormSubmissionForUser(userId, definitionId)` on `@/modules/forms/api`, dynamic-importing the store the way `listFormDefinitions` does. Newest row for that pair. Empty user, empty definition, or no row returns null. A different user’s row is not returned. Not behind `requireFormsAdmin`. No `'use client'` caller. | Success: the matching user’s newest payload. Failure: another user’s submission is hidden. Lint, `test:unit`, `check:atomic` |
| 28 | Forms edit. Update that latest submission in place on `@/modules/forms/api`. Older rows stay. Empty user or an unknown definition writes nothing. | A replaced file keeps history. A second user cannot update the first user’s row |
| 14 | Person card reads that door for the current status form and each event type’s form. Each field shows filled or missing. A file is the Media id. Older submissions stay in Forms. No answer columns on `sf_onboarding_*`. | A filled field shows filled. An empty payload shows missing. A status with no definition id shows no form |
| 15 | Apply uses the recruiting status’s Forms definition. Submit creates the Core user, stores the submission through Forms, signs the person in, and opens the driver home. A signed-in visitor goes to the home. Phone, driver code, and station project onto identity facts from field keys stored in Onboarding settings. | Pack off creates no user. Missing email on the form is refused. A second apply for an existing email does not create a second user |
| 16 | Who may edit, on the status: `driver`, `manager`, or `both`. The driver home renders that form only when the viewer is allowed. The person card edit follows the same rule. App admin and `admin.onboarding` edit bypass. | A driver is refused on a manager-only form. A manager is refused on a driver-only form. App admin is allowed |
| 17 | Required icons. The status stores the field keys that count, plus a colour for the step. Submitted is a non-empty Forms value. Approved is an Onboarding mark (`userId`, field key) with no copied value. The home shows empty, submitted, or approved, and the progress count. A status flagged `waitsForRequiredIcons` (the contract step) cannot become the main step until every listed icon is approved. | Empty is not approved. Approving one icon does not approve the others. The contract move is refused while an icon is not approved, and allowed when all are |
| 18 | Unlock graph. `sf_onboarding_status_unlocks` (`fromStatusId`, `toStatusId`). One main step stays on the identity facts. Entering a step adds that step and its unlock targets to `sf_onboarding_open_steps`. Open steps stay open. The person card lists the main step and the open steps, each with its form from slice 14. A self-edge and an unknown status are refused. Staff still move the main step. | An unlock opens the target and leaves the previous step open. A self-edge is refused. Deleting a status used by an edge is refused |
| 19 | PrimeOne seed, only for missing keys. Reuse `recruiting` as sign-up and `active` as active. Add `contact_made`, `exam_booking`, `trial`, and `contract` when absent. Edges: recruiting → contact made → exam booking → trial → contract → active. `contract` waits for required icons. Do not copy Joomla group ids or RSForm ids. | Re-running the seed does not duplicate keys or edges. Existing `active` and `recruiting` rows stay |
| 20 | Page above the particle. `pageId` loads through `loadModuleDoor('pages-api-server')` → `findPageById`. Pages owns the article. Pages off, an empty id, or a missing page leaves the particle as it is today. Add `optionalRequires: product:pages`. | A stored page id renders that page above the home. An empty id renders the home alone |
| 21 | Account menu. When Onboarding is on and the person has a status, the Core account menu shows that status label and its colour from slice 17. It loads `onboarding-api-server`. No static Core → Onboarding import. Pack off or no status → menu unchanged. | A status colour shows for that person. Pack off shows no step |
| 22 | Workers table. Columns: person, main step, event stack, notes, log. Filters: step (already there), event type, event day, and to-do tags. | A to-do tag filter hides a person without that tag. Event day matches the event date. The log column shows the latest mail-log subject |
| 23 | Live rows. After a successful invite or apply, publish on Core RealtimePort channel `onboarding:workers`. The workers table refreshes on that event. Publish failure is logged and does not roll back the user. Realtime off → the table still loads on navigation. | A published event refreshes the list. A thrown publish leaves the new user in place |
| 24 | Confirmation send. The event card fills the type’s Email Manager starter with depot, date, time, address, and trainer. Staff may edit that one message, send it with `emitEmailTrigger`, or copy it. The mail log stores the filled text. The template is unchanged. | Send writes a mail log and does not change the template. An event type with no template id is refused |
| 25 | Outcome action. A result may optionally advance the main step. No action is the default, and a result with no action does not move the step. The contract wait from slice 17 still applies. | `passed` with no action leaves the status. `passed` with an advance action moves the main step. The same action is refused while required icons are open |
| 29 | Training points move to Forms. The fourteen sections (shown / practiced / independent) are a Forms definition on the training step. The report keeps trainee, instructor, rounds, drove, passed, and the submission id. Checklist JSON stops being the answer store. | A saved point is in the submission. The report row has no copy of the point text |
| 30 | Event dates. Staff-set requested dates are written onto the latest submission through slice 28. The event row keeps confirmed day, outcome, trainer, and depot. A newer empty submission does not clear those dates. | An empty resubmit leaves the staff-set date. The outcome stays on the event |
| 31 | Stations. After Fleet slice 2, the picker reads `@/modules/fleet/api`. The Onboarding depot list remains only while Fleet is off. | Fleet on: a Fleet station appears and an Onboarding-only depot does not. Fleet off: the fallback list still loads |

## Checks

- Slices 13 and 28 are the Forms door edits. Later slices call `@/modules/forms/api`.
- Slice 20 is the only slice that adds `optionalRequires` for Pages. Slice 31 adds `optionalRequires: product:fleet` once that manifest exists.
- Slice 21 is the only slice that edits the Core account menu, and only through `loadModuleDoor`.
- Schema slices (17, 18, 29) are owner-module `ADD COLUMN` or new `sf_onboarding_*` tables. No Forms or Pages table changes. Slice 29 stops writing checklist answers on the report.
- Do 26 and 27 before Fleet. Do 13 before 14 and 28. Do 28 before 15, 30, and the contract correction in Documents slice 6. Do 17 before 18, and 18 before 19. Slices 20–24 can follow 16 in any order. Slice 25 is after 19. Slice 29 follows 28. Slice 31 follows Fleet slice 2.
