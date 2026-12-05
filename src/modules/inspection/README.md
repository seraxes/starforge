# product:inspection

Layer: advanced

Class: advanced — domain product. Hard `requires`: Media. No `optionalRequires` yet (Documents, Support, Scan come later). `defaultEnabled: false`. Does not require Fleet, Onboarding, or Forms.

Status: **I4 in tree** (`defaultEnabled: false`). Templates, items, and runs (`sf_inspection_templates`, `sf_inspection_items`, `sf_inspection_runs`, `sf_inspection_results`). Admin `/admin/inspection` (Events shell) starts and finishes runs. Door `inspection-api` / `runInspectionDoor` exports `listRunsForSubject` and `getHomeSummary`. Pack off → disabled and writes nothing. No template seed (PrimeOne vehicle seed is I5). No Fleet vehicle section (I5). InspecTra is the quality-management site that turns this module on — it is not the module id. Design: [company-pack-plan](../../../docs/project-context/docs/company-pack-plan.md). Ownership: [2026-12-03-company-pack-ownership](../../../docs/project-context/docs/decisions/2026-12-03-company-pack-ownership.md).

One checklist engine. A template is the list of checks. A run is one pass of that template against a subject, by one person, with a result. A failed run does not change the subject.

## Owns

- Fail-closed door (`runInspectionDoor`)
- Template (key, label, subject kind, enabled) and its items — **I2**
- Run: template key, subject kind + id + label snapshot, inspector user, started, finished, result (`incomplete` / `pass` / `fail`) — **I3**
- Item result: value, Media ids, optional ticket id (plain text) — **I3**
- `listRunsForSubject`, `getHomeSummary` — **I4**

**Rule of thumb:** Inspection owns the checklist template and the run. It never writes another pack. Fail does not change a subject, open a ticket, or move stock. Tickets are Support. Stock is Resources. Subject catalogs stay with their owners. Subject kind is whatever string the site stores; adding a kind does not require a Fleet change.

## Consumes

- **media** — photos as Media ids on results (I3). Hard require from I1; Inspection does not upload a file
- **documents** (optional, later) — render the finished run
- **support** (optional, later) — a failed item may store a ticket id. The ticket is opened by the caller
- **scan** (optional, later) — prefill a text item from a photo. Scan owns the pixels
- **Core ACL** — `admin.inspection` (view / edit / manage). App admin bypasses (`sf-staff-bypass`)
- **Core RateLimiter** — start and finish member writes

Forms is not required. A pass / fail / measure / photo row is this pack's item, not a second form builder.

## Public door

`@/modules/inspection/api` and `@/modules/inspection/api.server`. Door id: `inspection-api`.

Frozen exports on `api.server`: `runInspectionDoor`, `INSPECTION_MODULE_ID`, `listRunsForSubject`, `getHomeSummary`. Pack off → `{ ok: false, reason: 'disabled' }` and work does not run. Pack on:

- `listRunsForSubject` returns runs for matching subject kind + id. Empty kind / empty id refused. A kind that no template uses is refused. Known kind with no runs → []. Does not include another subject
- `getHomeSummary` returns Company home rows (unfinished = incomplete; failed = fail; tone warning when count > 0). Pack off or missing `admin.inspection` view → disabled. Pass is not a row. Does not build the Core page

Template/item/run writes stay inside the pack (admin actions / stores). A client file must not import the server door.

## Surfaces

| Surface | Path |
| --- | --- |
| Templates, items, and runs | `/admin/inspection` — CRUD + start/finish. Disabled templates stay on the list |
| My inspections | `/account/inspections` — not started (do not add in I4) |

ACL area `inspection` → `admin.inspection`. Staff is app admin or `admin.inspection` edit. Company home page gate stays the four packs it has now; Inspection is in the door list only.

## Boot and jobs

None.

## Schema

I3 tables: `sf_inspection_templates`, `sf_inspection_items`, `sf_inspection_runs`, `sf_inspection_results`. Plain text ids. No FKs to other packs. Run stores template key + subject label snapshot. Result stores Media ids and optional ticket id as text. I4 adds no table.
