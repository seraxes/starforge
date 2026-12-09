---
kind: plan
last_verified: 2026-12-09
---
# Plan — per-company Dashboard layouts (multi-tenant layout scope)

**Status:** parked — not near build work. Superseded as a shipping plan by [user-dashboard-layout-park](./user-dashboard-layout-park.md) (instance-wide layout only until a real multi-tenant / group-ACL product exists). Keep this file for shape ideas (`sf_dashboard_layouts`, thin company registry) when that product unparks layout scope. Do not implement its slices.  
**Owner surface:** Core Dashboard host (`src/core/dashboard`).  
**Depends on (in tree):** instance-wide editable layout — [2026-12-09-editable-dashboard-layout](./decisions/2026-12-09-editable-dashboard-layout.md), `sf_site_settings.dashboard_layout`, Settings → Dashboard, pinned `attention.rail`.  
**Does not edit:** [admin-dashboard-plan](./admin-dashboard-plan.md) (history).  
**Note:** Earlier draft claimed “company before per-user”; that shipping order is not live — both scopes stay parked together.

---

## Goal

Reuse the same Dashboard catalog, `widgets[]` shape, resolve pipeline, and Customize UX so each **tenant company** on one Starforge instance can have its own enable / order / sizeOverride layout, while the **instance** layout remains the fallback default.

Layout scope only. Widget **data** stays whatever each card already loads (instance / pack ACL). This plan does not make cards filter by company.

---

## 1. What “company” means (chosen)

| Term | Meaning today | Scopes a Dashboard layout? |
| --- | --- | --- |
| **Company home** (`/admin/company`) | Core attention page. Stores nothing. Aggregates pack `getHomeSummary`. Own nav group. No entity id. | **No.** Stays separate from Dashboard widgets. |
| **Fleet rental company** (`sf_fleet_rental_companies`) | Pack catalog for vehicle-day rentals. | **No.** |
| **Documents company-contract** | In-pack signing workflow on `sf_documents_links` (`subjectKind` / `subjectId`); not DocuSign; not a tenant row. | **No.** |
| **Parked `product:organizations`** | Live-map parked durable orgs (club / company / team); Events/Social roster questions unresolved. Not scaffolded. | **No.** This plan does **not** unpark it. |
| **“Second courier company” (plans)** | Same modules on; edit catalogs/seeds — historically **not** a second org table on one install. | N/A until this plan’s registry exists. |
| **Tenant company** (this plan) | **New** thin Core registry — first real multi-company chrome key on one install. | **Yes.** `id` is the layout `scopeId`. |

**Today:** one site per install (`sf_site_settings.id = 'global'`). No `sf_company*`, no `activeCompany` switcher, no settings `scopeKind`.

**Chosen entity id:** `sf_companies.id` (text primary key, Core-owned). Introducing this registry is an intentional product step beyond current “company” vocabulary (home page / preset / contract workflow).

**Not Company home.** Company home keeps no entity and gains no layout id. Deep-links from Dashboard cards to Company home stay optional footer links only — no merge of home rows into Dashboard cards.

**Not Fleet rental companies / company-contract.** Different concepts; do not reuse those tables as tenant scope.

**Relationship to parked organizations:** Archive shape was durable orgs (club, company, team-as-membership). When that product lands later, either (a) organizations become the same Core table renamed/extended, or (b) organizations reference `sf_companies.id`. This plan only needs the thin registry for layout (and later other per-tenant chrome). Do not invent Social org graphs here.

---

## 2. Storage (chosen)

**Side table `sf_dashboard_layouts`**, not a second jsonb column / map on `sf_site_settings`.

### Why not keep stacking on `sf_site_settings`

- Instance already owns refresh interval + online window + one layout.
- N company layouts do not belong in one site-settings document.
- Fallback and unique scope keys are clearer as rows.

### Patterns considered (not chosen as the layout store)

| Pattern in tree | Why not the layout home |
| --- | --- |
| `sf_site_settings` singleton `global` | Fine for one layout; poor for N company docs (current home of instance layout — migrate off). |
| `sf_page_chrome` / `sf_site_chrome` | Row-per-id chrome; wrong domain (pages / site chrome, not Dashboard host). |
| `sf_pay_merchants` by `userId` | Per-user domain row in Payments; not Core Dashboard, not company tenant. |

Chosen store stays a dedicated `sf_dashboard_layouts` side table keyed by `(scope_kind, scope_id)`.

### Table shape

```text
sf_dashboard_layouts
  id            text PK
  scope_kind    text NOT NULL   -- 'instance' | 'company'  (later: 'user')
  scope_id      text NOT NULL   -- '' for instance; company id for company
  layout        jsonb NOT NULL  -- { version: 1, widgets: [{ id, enabled, order, sizeOverride? }] }
  updated_at    timestamptz NOT NULL
  updated_by    text

UNIQUE (scope_kind, scope_id)
```

**`widgets[]` contract unchanged** from [layout-document](../../../src/core/dashboard/layout-document.ts): `id`, `enabled`, `order`, optional `sizeOverride`. Card components and catalog contributions do not take a scope argument for chrome.

### Companion: thin company registry

```text
sf_companies
  id            text PK
  name          text NOT NULL
  slug          text NOT NULL UNIQUE
  enabled       boolean NOT NULL DEFAULT true
  created_at    timestamptz NOT NULL
  updated_at    timestamptz NOT NULL
```

No pack tables. No Company home storage. Membership for company-staff edit is **out of v1** (see §3).

### Instance knobs stay on site settings

`dashboard_refresh_interval_sec` and `dashboard_online_window_min` remain **instance-wide** on `sf_site_settings`. Only the layout document moves to scoped rows.

### Fallback (resolve order)

1. If viewer has an **active company** and a row `(company, companyId)` exists → use that layout.  
2. Else if row `(instance, '')` exists → use instance layout.  
3. Else → `null` → existing `defaultDashboardLayout(catalog)` (all catalog cards enabled, manifest order).

Missing company row does **not** auto-insert a copy of the instance layout on read. Editor may offer **Copy from instance** (write path only).

Pinned `attention.rail` rules stay identical for every scope.

---

## 3. Who may edit (chosen)

| Actor | Instance layout | Company layout | Create/disable companies |
| --- | --- | --- | --- |
| App admin / developer | Yes | Any company | Yes |
| `admin.settings` **manage** (same gate as today’s Customize / `updateDashboardSettingsAction`) | Yes | Any company | No — registry stays app admin / developer |
| Pack staff (`admin.fleet`, `admin.support`, …) alone | No | No | No |
| Company home viewers (pack view only) | No | No | No |
| Company staff (membership) | — | **Not in v1** | **Not in v1** |

**Rationale:** Do not invent a second Customize ACL. Layout edits keep `requireAdminArea('admin.settings', 'manage')` (app admin already bypasses). Pack ACL opens Company home and pack tools; it does not grant Dashboard Customize. Thin `sf_companies` CRUD is narrower (app admin / developer) until a membership model exists. Company-staff layout editors wait with per-user (or a later membership slice).

Read of `/admin` still uses existing widget ACL / module soft-off after layout apply — unchanged. Viewing `/admin` stays `admin.dashboard` (or app admin); editing stays Settings manage.

---

## 4. How `/admin` picks the active company (chosen)

**Cookie + optional URL**, not a permanent path prefix.

| Mechanism | Role |
| --- | --- |
| Cookie `sf_active_company_id` | Durable active company for `/admin` and Customize. Cleared or ignored when company missing / disabled / viewer may not use it. |
| Query `?company=<id>` | Optional deep-link / switcher write: set cookie then redirect to clean URL (or Customize with scope). |
| Admin chrome switcher | Shown when **≥1 enabled company** exists and viewer is app admin / developer. Options: **Instance default** (clear cookie) + each enabled company. |
| No companies yet | No switcher. Behavior identical to today’s instance layout. |

**Resolve on `/admin`:** `activeCompanyId` from cookie (validated) → load layout via §2 fallback.  
**Customize:** Settings → Dashboard edits the **current scope** (instance vs active company), with an explicit scope label in the lede. App admin may switch scope from the same switcher without leaving the page family. Saving never writes the wrong scope.

Do **not** invent `/admin/c/[companyId]` path nesting in v1.

---

## 5. Migration path (chosen)

1. Add `sf_companies` + `sf_dashboard_layouts` (migration).  
2. Copy non-null `sf_site_settings.dashboard_layout` into `(scope_kind='instance', scope_id='')`.  
3. Null/empty site column → no instance row (catalog defaults continue to work).  
4. Stop reading/writing layout on `sf_site_settings` in app code; heal / settings store drop the field.  
5. Drop `dashboard_layout` column in the **same** migration wave once the copy is verified (prefer one cutover, no long dual-write).  
6. Do **not** seed a company automatically. Existing installs keep instance-only until an admin creates a company and optionally copies layout.

Reset-to-defaults for a scope deletes that scope’s row (or writes null-equivalent by deleting the row), same UX as today’s “reset layout” → catalog defaults for that scope only.

---

## 6. Explicitly out (v1 and later deferrals)

### Not in this plan / not in v1

- Arbitrary BI / dashboard builder / custom chart designer.  
- Merging Company home pack rows into Dashboard cards.  
- Unparking full **organizations**.  
- **Per-user** layouts (`scope_kind='user'`) — parked with company scope; see [user-dashboard-layout-park](./user-dashboard-layout-park.md).  
- Company-staff / membership editors.  
- Company-scoped refresh interval or online window.  
- Scoping widget **query data** by company (layout chrome only).  
- Reusing Fleet rental companies as tenants.  
- Giving Company home an entity id or storing home tiles in layout jsonb.

### Card contracts

No change to widget contribution shape, soft-fail, ACL `area`, or SoftPlaceholder footers.

---

## 7. UX / API reuse

| Keep | Change |
| --- | --- |
| `normalizeDashboardLayout` / `mergeDashboardLayoutWithCatalog` / `applyDashboardLayout` | Unchanged document helpers |
| `resolveDashboardWidgets({ layout })` | Callers pass layout already resolved for active scope |
| Settings → Dashboard Customize form patterns | Add scope banner + load/save by scope; same widgets editor |
| Pinned `attention.rail` | Same |
| Catalog groups | Same |

New small Core helpers (names illustrative):

- `resolveDashboardLayoutForScope({ scopeKind, scopeId })` → document \| null with fallback chain.  
- `getActiveCompanyId(viewer)` / `setActiveCompanyId` (cookie).  
- Store CRUD for `sf_dashboard_layouts` and `sf_companies`.

---

## 8. Docs / decision when accepted

In the **accepting** change (not before):

1. Accept a decision file (template): company-scoped layouts via `sf_dashboard_layouts` + thin `sf_companies`; instance row is default; Company home remains separate.  
2. Update [architecture-current](./architecture-current.md) Editable Dashboard row only when unparked (instance + scoped layouts); until then the park plan owns the live-map wording.  
3. Update [src/core/dashboard/README.md](../../../src/core/dashboard/README.md).  
4. Amend [2026-12-09-editable-dashboard-layout](./decisions/2026-12-09-editable-dashboard-layout.md) consequences: company-before-user; storage moves to side table.  
5. Leave [admin-dashboard-plan](./admin-dashboard-plan.md) as history; pointer only if needed.

No new always-apply rule unless a later membership gate becomes cross-cutting.

---

## 9. Slices (ordered)

| Slice | Deliverable | Done when |
| --- | --- | --- |
| **0 — Accept** | Decision + live map + README pointers; this plan marked accepted | Docs only |
| **1 — Schema + migrate** | `sf_companies`, `sf_dashboard_layouts`; copy instance layout off site settings; drop column; heal/settings types updated | Migration + unit tests for store load/save instance row |
| **2 — Resolve by scope** | Layout loader with company → instance → catalog fallback; `/admin` uses active company cookie (validated) | `resolve` / layout tests green; no companies ⇒ identical to today |
| **3 — Customize by scope** | Settings → Dashboard load/save/reset for instance or active company; Copy from instance; scope label | Editor tests + manual Customize for two scopes |
| **4 — Companies admin + switcher** | Thin CRUD (name/slug/enabled) under Settings (or small Core admin page); chrome switcher; `?company=` sets cookie | App admin can create company, switch, customize, see `/admin` change |
| **5 — Harden** | Lint + area unit tests; soft-refresh unchanged; pinned rail; null layout paths; disabled company ignored | `npm run lint`, registered dashboard/settings tests; `check:atomic` N/A unless public doors touched |

One slice per chat after acceptance ([AGENTS.md](../../../AGENTS.md)).

---

## 10. Success check

- Same install can keep **instance** layout and add a **company** layout without reshaping cards.  
- No company rows ⇒ behavior matches current instance Dashboard.  
- Active company with no layout row ⇒ instance layout (then catalog).  
- Company home unchanged and not embedded as Dashboard widgets.  
- Per-user and per-company stay parked together until multi-tenant / group-ACL product ([user-dashboard-layout-park](./user-dashboard-layout-park.md)).

---

## 11. Open only after acceptance (implementation detail, not A/B product choice)

These are not product forks — fix during slice work without reopening §1–§6:

- Exact Settings IA for Companies CRUD (sub-nav under Settings vs Dashboard page panel).  
- Cookie flags (`HttpOnly`, `Path=/admin`, `SameSite`).  
- Whether Customize URL keeps `?company=` visible after switch or always cleans to cookie-only.
