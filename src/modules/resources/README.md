# product:resources

Layer: advanced

Class: advanced — domain product. Hard `requires`: Media. `optionalRequires`: Fleet (station read only), Documents (handover protocol). `defaultEnabled: false`.

Status: **R3 in tree** (`defaultEnabled: false`). Types, individual items, depot keys, person issue/return/lost/transfer, movement log, handover protocol through Documents, `listHeldBy`, and My items (`/account/items`). Tables `sf_resources_types`, `sf_resources_items`, `sf_resources_depots`, `sf_resources_movements` (with `media_id`). Admin `/admin/resources/types`, `/admin/resources/items`, `/admin/resources/depots`. Door `listHeldBy` (assigned + lost for a user), `getHomeSummary` (items out = assigned; low stock 0 until R4), `listResourceDepots` live. **Documents off still issues** (empty media id and link id). **Warehouse was not scaffolded** — this pack replaces it. **R4 is not started** (counted stock). Design: [company-pack-plan](../../../docs/project-context/docs/company-pack-plan.md). Ownership: [2026-12-03-company-pack-ownership](../../../docs/project-context/docs/decisions/2026-12-03-company-pack-ownership.md).

There is one stock pack. This pack owns who holds an item and, later, a count. It does not own purchasing, prices, or suppliers. Car phone and fuel card stay fields on the Fleet vehicle.

## Owns

- Fail-closed door (`runResourcesDoor`)
- Resource type catalog (`sf_resources_types` — key, label, tracking `individual` / `counted`, enabled, handover document required, size options for counted)
- Individual items (`sf_resources_items` — type id, label, note, status, holder kind + id)
- Depot key list (`sf_resources_depots` — key, label; catalog only while Fleet is off)
- Movement log (`sf_resources_movements` — append-only issue / return / lost; quantity 1; issue may store Documents `media_id` + `document_link_id`; ticket id empty)
- Person issue, return, transfer (return+issue), and lost
- Handover protocol resolve (R3) — render before the holder write; Documents file is not deleted if the item write then fails
- `listHeldBy` (user holder; assigned + lost), `getHomeSummary` (items out / low stock 0), `listResourceDepots`

**Statuses are fixed:** `in_stock`, `assigned`, `lost`, `retired`. Holder kind: `user` / `vehicle` / `depot` (empty while in stock). Person actions use holder kind `user` only.

**Rule of thumb:** Resources owns *who holds what*. Purchasing and suppliers are not this pack. Counted stock is later. Checklists are Inspection. Tickets are Support. No PIN, full card number, password, phone, or fuel card fields on items.

## Consumes

- **media** — photos and receipts as Media ids later (no second upload stack); handover file media id comes from Documents
- **fleet** (`optionalRequires`) — `listStations({ publishedOnly: true })` via `loadModuleDoor('fleet-api')` → `@/modules/fleet/api.server`. No Fleet store or schema. Fleet on → published stations as `{ id, label }` (shortName, then title, then id); depot keys are not appended. Fleet disabled → Resources depot key list. Thrown Fleet call → empty list (logged)
- **documents** (`optionalRequires`) — `renderDocumentTemplate` via `loadModuleDoor('documents-api-server')` → `@/modules/documents/api.server`. Subject `user`, subject id = receiving person, template `resources-handover`. Caller passes merge values (person user id, person name when known, item labels). Staff create the template in Documents if missing — Resources does not insert a Documents row. Does not call `sendDocumentForSignature` / DocuSign. Does not import Documents store or schema. Documents off / door disabled → issue still assigns with empty media and link ids. Render error → refuse issue; no movement; holder unchanged. Return and lost never call Documents
- **Core ACL** — `admin.resources` (view / edit / manage). App admin bypasses (`sf-staff-bypass`)

## Public door

`@/modules/resources/api` and `@/modules/resources/api.server`. Door id: `resources-api`.

Frozen exports on `api.server`: `listHeldBy`, `getHomeSummary`, `listResourceDepots`. Pack off → `{ ok: false, reason: 'disabled' }` and work does not run. Pack on:

- `listHeldBy` returns items whose holder kind is `user` and whose holder id matches (assigned + lost; hides `in_stock`). Empty user id → `[]`
- `getHomeSummary` returns Company home rows (items out = assigned count; low stock 0 until R4). Pack off or missing `admin.resources` view → disabled
- `listResourceDepots` resolves Fleet stations or Resources keys as above

Type and item writes stay inside the pack (admin actions / stores). A client file must not import the server door.

## Surfaces

| Surface | Path |
| --- | --- |
| Type catalog | `/admin/resources/types` — list, edit, deactivate, delete. Empty label / empty key / duplicate key refused. Delete refused when an item uses the type |
| Items | `/admin/resources/items` — create in_stock with empty holder; staff issue / return / give-to / mark lost. Issue media id shown when the issue movement has one. Label/note edit does not assign and writes no movement |
| Depot keys | `/admin/resources/depots` — key + label only. Empty label / duplicate key refused |
| My items | `/account/items` — signed-in read-only list (label, type, status). Pack off → not found. Signed out → login |

ACL area `resources` → `admin.resources`. App admin and `admin.resources` edit may issue / return / lost. Members may not.

## Boot and jobs

None.

## Schema

`src/modules/resources/schema.ts` — `sf_resources_types`, `sf_resources_items`, `sf_resources_depots`, `sf_resources_movements`. Plain text ids. No foreign keys. No `sf_resources_stock` (R4). Movements are append-only (no update, no delete). `media_id` on movements (R3).

### Type rules (R1)

- Empty label / empty key / duplicate key refused. Tracking outside `individual` / `counted` refused.
- Size options are labels for counted only; individual stores an empty list.
- Deactivate sets enabled false; the row stays. Re-seed is not required; no PrimeOne item catalog invented in R1.
- Delete is refused when the helper is told that one or more items use the type. Delete of an unused type removes the row.

### Item rules (R1–R2)

- A new item is `in_stock` with an empty holder kind and an empty holder id. A create that includes a holder is refused.
- Empty item label refused. Unknown type refused. Disabled type refused.
- Label / note edit keeps status and holder. It refuses moving status to `assigned` and writes no movement.

### Holder / movement rules (R2–R3)

- One holder per individual item. Giving it to someone else is a return plus an issue (two movements) in one transaction. If either step would fail, neither movement is written.
- Issue: `in_stock` + empty holder → `assigned` + user holder; one `issue` movement. Second issue of an assigned item refused.
- Return: `assigned` → `in_stock` + cleared holder; one `return` movement recording the user who held it. Return of `in_stock` or `lost` refused. Return never requires a document and does not call Documents.
- Lost: `assigned` → `lost`; holder stays; one `lost` movement. Lost does not render. Lost item cannot be issued or returned.
- Counted type refused. Vehicle / depot holder refused. Empty user id refused.
- Handover (R3): when the type requires a protocol, render `resources-handover` before the holder write. Success stores `media_id` and `document_link_id` on the issue movement only. Documents off → still issue with empty ids. Render error → no movement; holder unchanged. Transfer renders for the issue half only; refuse → neither return nor issue. Quantity is 1. Ticket id empty.

### Depot keys (R1)

- Empty label refused. Duplicate key refused. Do not copy Fleet station columns into this table.

## Not in R3

- Counted stock (`sf_resources_stock`) — R4
- Real low-stock count — R4 (`sf_resources_stock`). Person-card “holds N items” — R5
- `product:warehouse` — superseded; do not scaffold
