# product:onboarding

Layer: advanced

Status: shipped as **`@seraxes/module-onboarding`**. Host keeps thin manifests, schema, messages (for codegen), pack CSS, and public-door / page / particle shims. The host `api.server` shim re-exports the installed package (`export *`) so Core Update can build while Onboarding stays on the pin. Forms, Media, Email Manager, and Profiles stay in the core tree behind their doors. Documents and Fleet are optional edges via `@/modules/documents/api.server` and `@/modules/fleet/api.server` only. Never copy Forms answers into Onboarding tables. Never call `getMailer()`.

Class: advanced — domain product. Hard `requires`: Forms, Media, Email Manager, Profiles. `optionalRequires`: Documents, Fleet. `defaultEnabled: false`.

The **driver-home** particle ships inside the same package (not a second `@seraxes` pack).

Onboarding admin chrome matches Events (workers, person card, statuses, settings, training — cards, fields, bottom-right actions, `admin-control-row` filters). Public Onboarding skin (apply + driver home) uses the active skin tokens via `onboarding.css` / `manifest.styles`. Requests remains open. Design: [onboarding-pack-plan](../../../docs/project-context/docs/onboarding-pack-plan.md). Coding slices: [onboarding-build-spec](../../../docs/project-context/docs/onboarding-build-spec.md). Remaining open work: [onboarding-remaining-plan](../../../docs/project-context/docs/onboarding-remaining-plan.md). Documents QES company-contract caller: [onboarding-qes-caller-plan](../../../docs/project-context/docs/onboarding-qes-caller-plan.md).

## Owns

- Fail-closed door (`runOnboardingDoor`)
- Status builder (`sf_onboarding_statuses`) — name, key, phase (`recruiting` / `declined` / `inactive` / `active` / `banned`), display label, action chip, next-step message, optional Pages page id (plain text; Pages owns the article), bookable (synced from active phase), optional Forms definition id, who may edit that form (`driver` / `manager` / `both`, default `both`), required field keys, step colour, `waitsForRequiredIcons` (default false), reminder Email Manager template id (recruiting only). Adding a named status is enough for later pickers to list it. No Joomla group ids.
- Required-icon approval marks (`sf_onboarding_required_approvals`) — user id + field key, who approved, when. No copied Forms value. Unique per user + field key. Empty value cannot be approved. App admin and `admin.onboarding` edit may approve or clear; the driver cannot. A move onto a status with `waitsForRequiredIcons` is refused inside `writeIdentityFacts` until every listed key is approved.
- Unlock edges (`sf_onboarding_status_unlocks`) — `fromStatusId` → `toStatusId`. Unique pair. Self-edge and unknown status refused. Staff add/remove on the status admin page (no graph canvas). Deleting a status used by an edge is refused.
- Open steps (`sf_onboarding_open_steps`) — `userId` + `statusId`. Entering a main step (after the required-icon gate) adds that step and its unlock targets; previous opens stay. The main step itself stays on identity facts; staff still move it with the status control.
- Dashboard tiles (`sf_onboarding_dashboard_tiles`) — title, icon, URL, order, published, status ids (empty = every status), staff-only. Feed the `driver-home` particle. Staff: `viewer.isAppAdmin` or `viewerMayAccessAdminResource(viewer, 'admin.onboarding', 'edit')`.
- Identity facts on the Core user id (`sf_onboarding_identity_facts`) — current status (one main step), driver code (unique, 4–6 digits; blank clears), phone, station id, home-run allow / free km, trainer, Clearquote
- Procedure events (`sf_onboarding_events`) — `kind` is an event-type catalog key (plain text, no FK); location, address, date, time, courier, meeting mode, exam URL, applicant response, outcome (+ actor/time), also-trial, requested dates / submission id, due notice. Create and update stay. Delete removes one card and does not delete the type. Outcome is the event’s own result and never advances the main status. Trainer assign is dual: internal `instructorUserId` (our Core user with identity `trainer=true`, links a trainer slot) or external free-text `courierName` / `courierPhone` only (no account, no calendar row). Decision: [2026-12-10-onboarding-trainer-identity](../../../docs/project-context/docs/decisions/2026-12-10-onboarding-trainer-identity.md).
- Notes (`sf_onboarding_notes`), follow-ups (`sf_onboarding_follow_ups`), calls (`sf_onboarding_calls`), mail log (`sf_onboarding_mail_logs`)
- Staff tag catalog (`sf_onboarding_tags`) — label, color, to-do, fade. Empty label refused. Seeds Waiting (blue), On hold (orange), Action required (red, to-do), No response (yellow) are examples staff can edit or add to — not a fixed set. A tag marks a person; it does not move status. Follow-up stores catalog tag ids only (no second free-text tag list). Unknown tag id refused.
- Invite — create Core user, place in seeded recruiting, emit set-password + application mail via `emitEmailTrigger` (never `getMailer()`), record `account_invite` mail log
- Event confirmation (slice 24) — event card fills the type’s Email Manager template (depot, date, time, address, trainer, person name/email, examUrl when used); staff may edit that one message, send via `emitEmailTrigger` with one-shot subject/body, or copy; mail log stores the filled text; template row unchanged. Empty template id refuses fill and send. Never `getMailer()` / `updateEmailTemplate`
- Event requested dates (slice 30) — staff-set dates on the event card write onto the latest Forms submission for the event type’s definition (`dateFieldNames` in order) via `createFormSubmissionForUser` / `updateLatestFormSubmissionForUser`. No definition or no date field names refuses the write and leaves the event row unchanged. An empty resubmit keeps staff-set dates in the payload before the door call. Confirmed day, outcome, trainer, and depot stay on the event and are not written into the submission.
- Email Manager starters for account invite, application, status reminder, and event confirms
- Email bindings (slice 8) — Onboarding stores Email Manager template ids only (subject/body stay in Email Manager). Reminder id on a recruiting status; invite id in module settings (`sf_module_settings`); one template id per event type on the catalog. List/read/seed through `@/modules/email-manager/api.server` only. Empty clears; unknown id refused; reminder on a non-recruiting status refused. Seeding a missing starter creates the Email Manager template and stores that id on ride-along, test day, and trial day when the catalog row is empty.
- Email editor popup (slice 9) — Edit on a bound template opens `/admin/email/templates/[id]?embed=1` in a dialog. Email Manager owns the embed flag and save (`updateEmailTemplateAction`). Empty template id is refused and does not open the dialog. Closing leaves the picker on the same id. Onboarding does not copy the template form and never calls `getMailer()`.
- Forms editor popup — Edit on a status with a stored Forms definition id opens `/admin/forms/[formId]?embed=1` in a large dialog. Forms owns the embed flag and save (`saveFormDefinitionAction`). Empty form id is refused and does not open the dialog. Create (when the status has no form) builds a definition through `@/modules/forms/api.server` (`createFormDefinition`), stores the new id on the status, and opens the same dialog. Closing leaves the picker on that id. Onboarding does not copy the Forms canvas or build a second field editor.
- Event-type catalog (`sf_onboarding_event_types`) — key, label, enabled, Email Manager template id, Forms definition id, date field names, active status ids, completed status ids. Seeds `ridealong`, `testday`, `trialday`, and `trainingday` start enabled and are not the only types. Empty label is refused. Duplicate key is refused. Deactivate sets enabled false: the type stays on existing person cards and is hidden from the new-event kind list. Delete removes a type only when no person card uses that key; if a card exists, delete is refused and the type stays. Staff: `viewer.isAppAdmin` or `viewerMayAccessAdminResource(viewer, 'admin.onboarding', 'edit')`. Moving a person onto a completed status for a type sets that person’s open event of that type to outcome `passed` (never `failed` or `no_show`). Does not change the person’s status from the outcome.
- Depots (`sf_onboarding_depots`) — short name + address. Empty name refused. Catalog for pickers only while Fleet is off. Settings depot editor stays; do not write Fleet stations into this table. Table is kept even when Fleet is on.
- Training reports (`sf_onboarding_training_reports`) — trainee / instructor user ids, date, depot key/label, training day, plate, rounds, drove, status `open` \| `closed`, passed `yes` \| `no` \| `partial` \| empty, note, Forms `submissionId` for training points (`onboarding-training-points`), empty checklist column, PDF `mediaId`
- Training save log (`sf_onboarding_training_save_logs`) — report id, actor, action `save`, time
- Qualifications (`sf_onboarding_qualifications`) — created on checklist or quiz pass with a date; unique per person + source; never changes status
- Quiz attempts (`sf_onboarding_quiz_attempts`) — form definition id, attempt id, passed, result note (questions stay in Forms)
- Our instructors — identity fact `trainer=true` on the Core user (Active Drivers / person facts; Fleet may write the same flag through the door). Name/email stay on Core; phone on identity. Not a second person table.
- Trainer slots (`sf_onboarding_trainer_slots`) — `instructorUserId` (must be `trainer=true`), date, slot index 1–3, start time, location code, trainee, kind `ridealong` \| `induction`, status `pending` \| `accepted` \| `cancelled`; optional `eventId` when bound to a procedure event. The Training calendar lists only these instructors and their slots.
- `sf_onboarding_trainers` — legacy catalog (name, phone, optional linked user). Not the source of truth for our instructors; do not create a row for a flagged driver. External contacts stay on the event courier fields (optional recall from past external events).
- Training PDF — when Documents is on, `renderDocumentTemplate` (subject `onboarding`, subject id = report id, template `training-report`); on success store returned `mediaId` on the report. When Documents is off, pack-local `renderTrainingReportPdf` + Media ingest. Authz-disabled Documents door → leave report `mediaId` unchanged; no pack-local PDF for that attempt. Licence / health / contract stay on document slots.
- Document slots (`sf_onboarding_document_slots`) — kinds `driving_licence` / `health_booklet` / `contract`; `mediaId` for the file; `validUntil` date only. Empty valid-until is missing (not expired). Past date is expired. Presence-only import → empty valid-until. Answers stay in Forms.

Driver-home particle (`driver-home`) is in tree.

## Consumes

- **forms** — one definition id per status; quiz questions, correct answers, and pass mark stay in Forms. This pack stores the attempt id and result only. Training points are Forms definition `onboarding-training-points` (seeded via `ensureFormDefinitionSeed`; report keeps the submission id). Event types also store a Forms definition id and `dateFieldNames` for requested dates; staff event-card saves write those dates onto the latest submission through the Forms door. Status Edit/Create opens the Forms builder with `?embed=1` via `@/modules/forms/api.server` (`createFormDefinition`). Never import Forms private files.
- **media** — kept files and training PDF bytes as `mediaId`. No onboarding library.
- **email-manager** — starters + `emitEmailTrigger` + `listEmailTemplates` / `findEmailTemplateById` / `seedEmailStarter` via `@/modules/email-manager/api.server`. Edit dialog loads Email Manager’s template editor with `?embed=1`. Never `getMailer()`. Never import Email Manager private files.
- **profiles** — labels and avatar; phone fallback only when the onboarding phone fact is missing. Name and email stay on the Core user.
- **documents** (optional) — training-report template render via `loadModuleDoor('documents-api-server')` → `renderDocumentTemplate` on `@/modules/documents/api.server` (no static advanced→advanced import). Pack off → pack-local PDF. Authz disabled → leave report `mediaId` alone. Person-card company-contract send (caller slice 1) calls `sendCompanyContract` through the same door and passes `submissionId`, `address`, `ev_id`, `mediaId`, and signer fields. Documents off or disabled leaves the contract slot unchanged. Driver home (caller slice 2) lists that company-contract link through `listDocumentLinks` on the same door and shows a `/api/media` download of the current `mediaId`. The courier downloads their own PDF. A stranger gets 404. Documents off or disabled leaves the driver home unchanged. Licence / health / contract stay on document slots; `validUntil` stays on the contract slot. After signed (caller slice 3), the person card reads the signed `mediaId` through `listDocumentLinks` on the same door and stores it on the contract slot. `validUntil` stays on that slot. Documents off or disabled, or a contract that is not signed, leaves the slot `mediaId` unchanged. Onboarding does not read Documents tables.
- **fleet** (optional) — station picker via `loadModuleDoor('fleet-api')` → `listStations({ publishedOnly: true })` on `@/modules/fleet/api.server` (no static advanced→advanced import; server `listStations` / `listOnboardingStations` only; no client import of Fleet’s door; no Fleet store/schema). Fleet on → published Fleet stations (`{ id, label }` from shortName / title / id). Fleet off (`disabled`) or missing door → Onboarding depot catalog. Thrown Fleet call → empty list (logged; no depot fallback). This pack stores the station id on identity facts.
- **Core ACL** — `admin.onboarding` (view / edit / manage). Staff: `viewer.isAppAdmin` or `viewerMayAccessAdminResource(viewer, 'admin.onboarding', 'edit')`. Staff bypass is additive (`sf-staff-bypass`).
- **Core users** — the person is the Core user. No second account copy. Invite never imports passwords.

## Public door

`@/modules/onboarding/api` and `@/modules/onboarding/api.server` (host shims → `@seraxes/module-onboarding`). Door ids: `onboarding-api`, `onboarding-api-server`. Other packs must not import the package store or schema.

Server exports (pack off → `runOnboardingDoor` returns `disabled` and does not run the work):

- `runOnboardingDoor`
- `listOnboardingStatuses` — includes phase, display label, action chip, next-step message, reminder template id, attached form id; seeds recruiting / active / inactive / closed (declined) / banned
- `getOnboardingIdentityFacts` / `writeOnboardingIdentityFacts` — status change may set open event outcomes to `passed` when the new status is listed as completed for that event type
- `isOnboardingUserBookable(userId)` — true only when the status flag is on. Missing person is false. Pack off returns `disabled`, which is not bookable. Fleet checks vehicle access itself
- `listOnboardingStations` — Fleet published stations when that door is on; Onboarding depot catalog while Fleet is off (empty when no depots)
- `listOnboardingWorkers` / `getOnboardingPersonCard` / `listOnboardingEventsForUser`
- `inviteOnboardingPersonDoor` — create user + recruiting + mail; off → no user
- `setOnboardingEventOutcomeDoor` — outcome only; status unchanged
- `ensureOnboardingEmailStartersDoor` / `seedOnboardingEmailStartersDoor` — seed also binds empty Onboarding template ids
- `loadOnboardingSettingsDoor` / `saveOnboardingSettingsDoor` — invite template id + public-apply field keys (email, name, phone, driver code, station). Event-type template ids and Forms / date fields / active / completed status ids live on the catalog.
- `getOnboardingLatestTrainingResult` / `listOnboardingTrainingReports` / `listOnboardingQualifications`
- `saveOnboardingTrainingReportDoor` / `recordOnboardingQuizAttemptDoor` — pass creates qualification; status unchanged
- `listOnboardingDocumentSlots` / `saveOnboardingValidUntilDoor` — licence / health / contract dates; empty = missing
- `getHomeSummary` — Company home rows (new applicants / open to-dos / events in 48h); pack off or missing `admin.onboarding` view → disabled

Account doors (via `loadModuleDoor('onboarding-api-server')`): `exportOwnOnboardingRecord` for download; `hideOwnedOnboardingContent` keeps rows (staff accounts refused); `purgeOwnOnboardingRecord` deletes rows when Core asks after retention. The member hide path never calls purge. The registry lists every `sf_onboarding_*` table. Site catalogs (statuses, unlocks, tags, depots, event types, dashboard tiles) stay. Pack off → export is null and hide / purge return `disabled`.

No Core fact-map port.

## Admin surfaces

`/admin/onboarding` — people table + invite (Events / Page Settings chrome; selects controlled). Status column shows the display label.  
`/admin/onboarding/people/[userId]` — main status picker, open-step list (main + parallel opens), required icons (empty / submitted / approved + Approve/Clear for staff), Forms answers for the main step, each other open step with a form, and each event type’s form (each field filled or missing; file = Media id; server reads `@/modules/forms/api.server`; no answer columns on `sf_onboarding_*`), current-status form editor when who-may-edit allows the viewer (same save action as the driver home; other open-step and event-type blocks stay filled/missing only), valid-until dates, company-contract send (Media PDF picker; `sendCompanyContract` through `loadModuleDoor('documents-api-server')`; Documents off or disabled leaves the contract slot unchanged), after signed the contract slot stores the returned signed `mediaId` and keeps `validUntil`, event cards (create, update, delete one card; new-event kind list is enabled types only; confirmation fills / edits / sends / copies one Email Manager message), notes, follow-up (catalog tag checkboxes), calls, mail log.  
`/admin/onboarding/statuses` — status builder (phase, display label, action chip, next-step; Forms definition + who may edit; required field keys, step colour, wait-for-icons; unlock targets add/remove; reminder template picker on recruiting rows; controlled selects; bottom-right Save). Edit on a reminder opens the Email Manager template editor in a dialog (`?embed=1`). Edit on a status form opens the Forms builder in a large dialog (`?embed=1`); Create builds a definition when the status has none.  
`/admin/onboarding/settings` — invite template; public-apply field keys (email, name, phone, driver code, station); event-type catalog (Add, Activate or Deactivate, Delete; template, Forms id, date fields, active / completed statuses; controlled selects; bottom-right Save); depot list; staff tag catalog (label, color, to-do, fade — controlled; bottom-right Save); dashboard tiles (Add / Delete; status multi-select controlled; bottom-right Save); seed starters.  
`/admin/onboarding/training` — Training area: **separate** reports and trainer-calendar views with **cross-links both ways** (not one combined dashboard for now); qualifications beside reports. Calendar = our `trainer=true` instructors only.  
Nav group `onboarding`. ACL area `onboarding`.

## Frontend

Navigation module views (not admin):

`/onboarding/apply` — applicant application through the recruiting status’s Forms definition. Submit creates a Core user (invite path), stores the Forms submission for that user id, projects mapped identity facts, signs the person in, and opens the driver home. A signed-in visitor redirects to the home. Empty recruiting form id refuses submit. Staff invite stays name/email/phone.  
`/account/onboarding` — signed-in user home. Current status label with step colour, action chip, next-step message, required icons (empty / submitted / approved + progress), that status’s dashboard tiles, and the status form when who-may-edit allows the viewer. No step yet → link to apply. Anonymous visitors go to login.

Nav keys: `apply`, `home`. Admin keys stay on `/admin/onboarding`.

## Boot and jobs

None.

## Known gaps

- No Core fact-map port.
- Wiring an event outcome to advance the main status is slice 25 of the [remaining plan](../../../docs/project-context/docs/onboarding-remaining-plan.md).
- Trainer identity wire-up (slice 32) is in tree — event `instructorUserId` + slot `eventId`, calendar filtered to `trainer=true`, external courier-only path ([decision](../../../docs/project-context/docs/decisions/2026-12-10-onboarding-trainer-identity.md)). Reports and calendar are separate Training views with cross-links.
- Person-card Forms answers (slice 14), apply through the recruiting form (slice 15), who-may-edit on the status (slice 16), required icons (slice 17), the unlock graph / open steps (slice 18), the PrimeOne status seed for missing keys only (slice 19), workers table (slice 22), confirmation send (slice 24), event dates (slice 30), and the station picker (slice 31) are in tree. Fleet workwear, shift changes, faults, and delay reports stay in Support / Fleet.
- Documents bridge (slice 6) is in tree — training PDF through Documents when on; pack-local while off.
- Documents QES D1–D10 are closed. Caller slices 1–3 are in tree: the person card calls `sendCompanyContract` through the Documents door; driver home shows the sent contract and a `/api/media` download; after signed, the contract slot stores the returned signed `mediaId` and keeps `validUntil`. [onboarding-qes-caller-plan](../../../docs/project-context/docs/onboarding-qes-caller-plan.md).
- Driver-home particle is in tree (`driver-home`; requires `product:onboarding`). Pack off or no signed-in person → renders nothing.

## Tests

Registered in `test:unit`:

- `door.test.ts` — on runs `work`; off returns `disabled`
- `status-rules.test.ts` — empty status name refused; phase active is bookable; a new named status is returned by the status list; bookable is the status flag only; driver code > 6 refused; Fleet contribution empty while Fleet absent
- `station-catalog.test.ts` — Fleet on lists a published station and omits depots / unpublished; Fleet on empty stays empty; Fleet disabled uses depots (or empty); thrown Fleet call returns empty
- `workers-list-rules.test.ts` — empty filter keeps the person; to-do tag hides without / keeps with; event day matches eventDate; latest mail-log subject wins
- `status-seed.test.ts` — missing contact_made inserted; contract waits for required icons with field keys; five PrimeOne edges planned once; second run inserts nothing; existing recruiting / active not rewritten
- `status-form-edit-rules.test.ts` — driver refused on manager-only; manager refused on driver-only; app admin and `admin.onboarding` edit allowed; blank audience defaults to both; unknown audience refused unless bypass
- `required-icons.test.ts` — empty value not approved; approving one key leaves others unapproved; flagged move refused while open and allowed when all approved; unflagged move succeeds while icons open
- `status-unlocks.test.ts` — entering a step with an unlock opens the target and leaves the previous open; self-edge refused; unknown status refused; deleting a status used by an edge refused
- `person-form-answers.test.ts` — filled field shows filled; empty payload shows missing; status with no definition id shows no form; file field shows the Media id; history keys skipped
- `email-binding-rules.test.ts` — recruiting status accepts a known template id; reminder on non-recruiting refused; unknown template id refused
- `email-template-embed.test.ts` — non-empty id builds `/admin/email/templates/[id]?embed=1`; empty id refused (no URL)
- `form-definition-embed.test.ts` — non-empty id builds `/admin/forms/[formId]?embed=1`; empty id refused (no URL)
- `event-type-settings-rules.test.ts` — completed status sets open event outcome to passed; same move does not set failed or no_show; empty depot name refused
- `event-type-catalog-rules.test.ts` — a new type with a label and unique key is accepted; empty label is refused; delete of a type that has a person card is refused; a deactivated type is omitted from the new-event kind list
- `tag-catalog-rules.test.ts` — empty tag label refused; a saved tag does not change the person’s status id; follow-up accepts a catalog tag id and refuses an unknown tag id
- `dashboard-tile-rules.test.ts` — a tile limited to one status is hidden on another status; empty status list shows for every status; unpublished tile is hidden
- `invite.test.ts` — invite creates a Core user and records `account_invite`; invite refused when off (no user)
- `confirmation.test.ts` — fill merges depot/date/time/address/trainer; send writes mail log with staff-edited one-shot text and does not update the template; empty template id refuses emit and mail log; Copy formats clipboard text only
- `apply.test.ts` — apply creates a user + Forms submission + sign-in; pack off / missing email / existing email / empty definition / invalid driver code create no user
- `procedure-rules.test.ts` — outcomes per kind; event outcome does not change status id
- `training-rules.test.ts` — checklist pass creates qualification and leaves status unchanged; quiz fail does not create qualification; checklist not 14 sections refused; trainer slot index above 3 refused; training points payload has section key + level; report checklist storage is empty; missing submission renders no points
- `training-documents-bridge.test.ts` — Documents on returns a mediaId to store; Documents off stores pack-local mediaId; authz disabled leaves mediaId and skips pack-local PDF
- `company-contract-documents-bridge.test.ts` — staff send calls `sendCompanyContract` through the Documents door and passes `submissionId`, `address`, `ev_id`, `mediaId`, and signer fields; Documents off or disabled leaves the contract slot unchanged; Onboarding does not read Documents tables
- `company-contract-driver-home.test.ts` — driver home shows the sent contract and a `/api/media` download; a stranger uses the existing `/api/media` 404; Documents off or disabled leaves the driver home unchanged
- `company-contract-signed-slot.test.ts` — after signed, the contract slot `mediaId` is the returned signed `mediaId` and `validUntil` stays on that slot; Documents off or disabled, or a contract that is not signed, leaves the slot `mediaId` unchanged
- `valid-until-rules.test.ts` — empty valid-until is missing (not expired); past date is expired; future date is not expired
