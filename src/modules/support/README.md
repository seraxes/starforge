# product:support

Layer: advanced

Class: advanced — domain product. Hard `requires`: Forms, Media, Email Manager. `optionalRequires`: Fleet. `defaultEnabled: false`.

Status: S6 public door + shift-change in tree (`defaultEnabled: false`). Support admin chrome matches Events (inbox, delay desk, kinds, ticket page — cards, fields, bottom-right actions, Add + / Close create). Public Requests (`/account/requests`) uses the active skin tokens via `support.css` / `manifest.styles` (pack cards, list, overdue chip; no admin panel classes). Public Onboarding skin is done. The Onboarding, Fleet, and Support chrome pass is done. The Support S7 import gate is in tree: import and write for a type are refused while that type’s reconcile has not passed. After a matching reconcile, this slice still writes nothing. Nothing is imported. Plan: [support-s7-plan](../../../docs/project-context/docs/support-s7-plan.md). Tables `sf_support_kinds`, `sf_support_tickets`, `sf_support_entries`. Admin `/admin/support` (inbox), `/admin/support/delay`, `/admin/support/kinds`, `/admin/support/[ticketId]`. Public `/account/requests` (Requests). Answers stay in Forms (definition id + submission id on the ticket). Door `openTicket` / `listTicketsForSubject` / `listOpenTicketsForUser` / `getHomeSummary` are live. Accepting a drop calls Fleet `cancelShift`. Accepting a handoff calls Fleet `reassignShift`. Reject leaves the shift. Support does not write a Fleet table. The service-issue comparer is in tree (`reconcileServiceIssue`); it writes nothing. Nothing was imported. The damage comparer is in tree (`reconcileDamage`); it writes nothing. Nothing was imported. The work-report comparer is in tree (`reconcileWorkReport`); it writes nothing. Nothing was imported. The item-request comparer is in tree (`reconcileItemRequest`); it writes nothing. Nothing was imported. The delay-report comparer is in tree (`reconcileDelayReport`); it writes nothing. Nothing was imported. S7 import plan: [support-s7-plan](../../../docs/project-context/docs/support-s7-plan.md). Design: [company-pack-plan](../../../docs/project-context/docs/company-pack-plan.md). Ownership: [2026-12-03-company-pack-ownership](../../../docs/project-context/docs/decisions/2026-12-03-company-pack-ownership.md).

There is one ticket engine. This pack owns the thread, the status, and the assignee. It does not own the subject. The driver-facing UI label is **Requests**, not Support.

## Owns

- Fail-closed door (`runSupportDoor`)
- Ticket kind catalog (`sf_support_kinds` — key, label, enabled, Forms definition id, who may open, due hours, status labels for the five fixed statuses, Email Manager template ids)
- Ticket (`sf_support_tickets` — requester, opened-by, subject snapshot, title, Forms submission id, status, assignee, priority, due, resolution)
- Thread entries (`sf_support_entries` — public reply, internal note, status change, assignment; Media ids allowed)
- "My requests" for the requester (`/account/requests`) — reply and status entries only; notes never shown; due time and overdue chip
- Staff inbox (`/admin/support`) and delay desk (`/admin/support/delay`)
- Mail starters + soft-fail `emitEmailTrigger` for received / answered / closed
- Live inbox channel ACL (`canSubscribeSupportChannel` on `support:inbox`)
- `getHomeSummary(viewer, now?)` Company home rows (new / overdue warning / unassigned); `planHomeSummary` count bag kept

**Statuses are fixed:** `new`, `in_progress`, `waiting`, `done`, `rejected`. A kind only relabels them. A sixth status is refused.

**Rule of thumb:** Support owns *the ticket thread*. A fault ticket does not change the car. Follow-up is a staff action in the owning pack. Accepting a drop calls Fleet `cancel`; accepting a handoff calls Fleet `reassign`. Reject leaves the shift. Support does not write Fleet tables. Stock is Resources. Checklists are Inspection. Forms already ships a `support` preset category — do not add a second intake builder. Answers stay in Forms.

## Consumes

- **forms** — the fields of each kind. Owners call `ensureFormDefinitionSeed` on `@/modules/forms/api.server` when a missing kind is inserted. Opening validates with `evaluateAndValidateFields` on `@/modules/forms/api`, then stores answers with `createFormSubmissionForUser` on `@/modules/forms/api.server` for the requester. Shift-change accept reads drop / handoff / target via `getFormSubmissionForUser` (owner match only). Support stores definition id and submission id. File values are Media ids via the Core Forms upload helper. Does not import the Forms store
- **media** — attachments as Media ids on replies/notes (no second upload stack)
- **email-manager** — `seedEmailStarter` + `emitEmailTrigger` for received, answered, closed. Never `getMailer()`. Empty template ids plan no emit. Audience is the requester Core email on the payload (not the Forms payload). Closed mail still runs only after the ticket actually becomes done or rejected
- **fleet** (`optionalRequires`) — `getShift` / `cancelShift` / `reassignShift` via `loadModuleDoor('fleet-api')` (same three methods on `@/modules/fleet/api.server`). No static Fleet import; no Fleet store or shift-rules. Fleet off refuses a shift-change open and writes nothing
- **Core RealtimePort** — new ticket pushed to `support:inbox` (`support.ticket.opened`). A thrown publish is logged; the ticket stays. No dependency on the parked Notifications module
- **Core ACL** — `admin.support` (view / edit / manage). App admin bypasses (`sf-staff-bypass`)
- **Core RateLimiter** — member open and workwear withdraw are rate-limited

## Public door

`@/modules/support/api` and `@/modules/support/api.server`. Door id: `support-api`.

Frozen exports on `api.server`: `openTicket`, `listTicketsForSubject`, `listOpenTicketsForUser`, `getHomeSummary`, plus `canSubscribeSupportChannel` for Realtime ACL. Pack off → `{ ok: false, reason: 'disabled' }` and work does not run (Fleet is not called). Pack on:

- `openTicket` uses the same write path as `openSupportTicketAction` (`openTicketInStore`). The client does not supply the requester id (requester = opener). A refused open writes no submission and no ticket
- `listTicketsForSubject` returns tickets for matching `vehicle` / `shift` subject id. Unknown subject kind refused. Empty subject id refused. No internal notes
- `listOpenTicketsForUser` returns the requester’s open tickets (not done / rejected) for Leaving. Reuses `ticketsForRequester`. No internal notes. Pack off or missing app admin / `admin.support` view → disabled
- `getHomeSummary` returns Company home rows (`new` / overdue warning / unassigned). Pack off or missing `admin.support` view → disabled. Does not build the Core page

Does not call `getMailer()`.

## Surfaces

| Surface | Path |
| --- | --- |
| Staff inbox | `/admin/support` — filters mine / unassigned / kind / status / overdue. App admin and `admin.support` view. Assign / reply / note / status need edit. Subscribes to `support:inbox` and reloads on `support.ticket.opened` |
| Delay desk | `/admin/support/delay` — kind `delay_report` tabs submitted / forwarded / accepted / rejected / all. Status write stays on the desk |
| Ticket thread | `/admin/support/[ticketId]` — entry log + staff actions |
| Kind catalog | `/admin/support/kinds` — list, edit, deactivate, delete. Forms definition opens in the Forms popup (`?embed=1`). Empty template ids fill from starters |
| My requests | `/account/requests` — signed-in list + open + public entries. Due time and overdue chip. Workwear withdraw while new. Heading **Requests**. Public color from active skin tokens (`support.css`). Pack off → not found. Signed out → login |

ACL area `support` → `admin.support`.

## Boot and jobs

None.

## Schema

`src/modules/support/schema.ts` — `sf_support_kinds`, `sf_support_tickets`, `sf_support_entries`. Plain text ids. No foreign keys to other packs.

### Kind rules (S2)

- Empty label / empty key / duplicate key refused. Who-may-open outside `driver` / `staff` / `both` refused. Negative due hours refused. A sixth status refused.
- Re-seed inserts a missing key only. An existing row keeps its label, enabled flag, form id, who-may-open, due hours, status labels, and template ids. Deactivate sets enabled false; re-seed does not turn it back on.
- Delete is refused when a ticket uses the key (real count from `sf_support_tickets`). Delete of an unused kind removes the row.
- Seeded keys when absent: `vehicle_fault`, `damage`, `work_problem`, `delay_report`, `shift_change`, `workwear`, `general`. Due hours on insert is 24. Matching Forms definitions use stable ids `support-*` under the ticket preset; existing definitions are not updated.

### Ticket open / My requests (S3)

- Unknown or disabled kind refused. New-ticket list is enabled kinds only (`kindsForNewTicket`).
- Who-may-open `staff` refuses a member. `driver` allows the member. Staff (`viewer.isAppAdmin` or `admin.support` edit) may open a driver or both kind for another person; the person is the requester, the staff member is the opener. A member cannot post someone else’s user id.
- Empty form definition id refused. `evaluateAndValidateFields` must pass before any write. Validation error → no submission and no ticket.
- Subject snapshot: non-empty `vehicle` → kind `vehicle` with that text as id and label; else non-empty `shift` → kind `shift` the same way; else empty.
- Title is the kind label. Status on create is `new`. Assignee empty. Priority `normal`. Resolved at and resolution note empty. Due at is created-at plus the kind’s due hours.
- My requests returns rows whose requester is the session user only. A query param does not change the requester.

### Staff inbox / entries / delay desk (S4)

- Entry types: `reply` (public), `note` (internal), `status`, `assign`. Requester list shows reply and status only — notes never.
- Reject requires a non-empty reason; empty reason writes no status change and no entry. Done may carry an empty note. Done/rejected stores `resolvedAt`. Only staff may reopen; reopen clears `resolvedAt`. Member reopen writes nothing.
- Assign sets assignee; empty is unassigned. Reply/note may store Media ids (empty allowed). No second upload stack.
- Overdue = not done/rejected and `dueAt` before now. Chip only — no escalate, no reassign.
- Workwear requester may withdraw while status is `new` (rejected + reason `Withdrawn` + status entry). Other kinds or not-new refused. Rate-limited.
- Delay desk is the inbox for `delay_report`. Tabs: submitted (`new`), forwarded (`in_progress`), accepted (`done`), rejected, all (includes `waiting`). Status write stays on the desk; reply is data (confirmation sentence, report id, five counts, poll revision, cards/log with page clamp + desk URL).

### Mail and live inbox (S5)

- Starters (ensure only when missing): `product:support/received`, `product:support/answered`, `product:support/closed`. Tokens: `name`, `title`, `status`, `link` (`/account/requests`). Audience: requester `email` on the payload.
- Empty kind template ids fill with starter template ids. Set ids stay. Label / who-may-open / due hours / status labels are not rewritten.
- Emit after save: received on new ticket; answered on public reply (not note); closed when status becomes done or rejected (including workwear withdraw). Skip when Email Manager is off, the kind template id is empty, or the requester has no Core email. Thrown emit is logged; the row stays.
- Publish on `support:inbox` / `support.ticket.opened` after a new ticket (ticket id + kind key only). Thrown publish is logged; the ticket stays. Staff inbox subscribes via `@/core/realtime/client` and reloads; realtime off still shows the page-loaded list.
- `canSubscribeSupportChannel`: only `support:inbox`, only app admin or `admin.support` view. Members and other channels refused.
- My requests shows due time and the overdue chip for open past-due tickets; done tickets are not overdue. Inbox shows due time beside the overdue chip.

### Public door + shift-change (S6)

- Kind key `shift_change`. Pack action and door share one planner (`openTicketInStore`).
- Fleet disabled, missing shift, or thrown Fleet read → refuse open, write nothing.
- Shift status must be occupying: `sent`, `accepted`, `accepted_changed`, `accepted_changed_params`, `accepted_no_tour`, `awaiting_transfer`. `pending_approval`, `rejected`, `cancelled`, `completed` refused.
- Shift date on or before today + 14 days. Later refused (driver can cancel without a ticket).
- One open shift-change ticket per shift (status not done and not rejected).
- Form kind `drop` or `handoff`. Handoff with empty target driver refused. Do not call reassign at open time.
- Accept (done) + drop → `cancelShift` with staff actor before the ticket write. Accept + handoff → `reassignShift` with the target from Forms. Fleet decides bookable/free. Failed or disabled Fleet leaves the ticket unchanged and writes no status entry.
- Reject → no Fleet call; the shift stays.
- Drop / handoff / target are read from the Forms submission via `getFormSubmissionForUser` (requester + stored submission id). Not copied onto the ticket.
- `getHomeSummary`: new = status `new`; overdue = `isTicketOverdue` (tone warning); unassigned = open and empty assignee. `planHomeSummary` still returns the open/overdue/unassigned count bag.
- Service-issue comparer (`reconcileServiceIssue`): compares already-normalized `sourceKey` + `vehicleKey` + type + note + status for kind `vehicle_fault`. Writes nothing. Does not read Forms or compare photos. Empty export refused. Nothing imported.
- Damage comparer (`reconcileDamage`): compares already-normalized `sourceKey` + `userKey` + `vehicleKey` + `shiftKey` + date + amount for kind `damage`. Writes nothing. Does not read Forms, compare report/photo Media ids, parse money, or compare status. Empty export refused. Nothing imported.
- Work-report comparer (`reconcileWorkReport`): compares already-normalized `sourceKey` + `userKey` + note + status for kind `work_problem`. Writes nothing. Does not read Forms, compare photo Media ids, or compare a vehicle. Empty export refused. Nothing imported.
- Item-request comparer (`reconcileItemRequest`): compares already-normalized `sourceKey` + `userKey` + category + item + size + quantity + status for kind `workwear`. Writes nothing. Does not read Forms, compare the clothing-type catalog, resolve an item name, or write Resources stock. Empty export refused. Nothing imported.
- Delay-report comparer (`reconcileDelayReport`): compares already-normalized `sourceKey` + `userKey` + depot + cargoKey + customer + minutes + reason + status for kind `delay_report`. Writes nothing. Does not read Forms, resolve a depot or customer name, or compute a bonus. Empty export refused. Nothing imported.
- Support S7 import gate: import and write for service issue, damage, work report, item request, and delay report are refused while that type’s reconcile has not passed. An empty export refuses. A missing reconcile result leaves Joomla as the system of record. Comparers keep writing nothing. Do not invent a Joomla column map. `defaultEnabled` stays false. Plan: [support-s7-plan](../../../docs/project-context/docs/support-s7-plan.md).
- Service-issue import: after a real export and a passing `reconcileServiceIssue`, rows import as closed `vehicle_fault` tickets. Normalize only fields present on that export (`id`, `vehicle_id`, `issue_type`, `detail`, `note`, `status`, `created_by`; files `issue_id` + `path`). `submitted` maps onto comparer status `new`. Empty `note` uses `detail`, then `issue_type`. Answers stay in Forms (`support-vehicle-fault`). Photos stay Media ids when those ids are already stored. `sourceKey` is the identity; a replay does not insert a second ticket. `sf_support_tickets.source_key` stores that identity. Damage, work report, item request, and delay report stay unimported.
