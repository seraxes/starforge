---
kind: plan
last_verified: 2026-12-09
---
# Plan — park per-user Dashboard layouts (and premature company scope)

**Status:** accepted park. Do not implement per-user or per-company layout scope until a later product decision unparks it.  
**Owner surface:** Core Dashboard host (`src/core/dashboard`).  
**Depends on (in tree):** instance-wide editable layout — [2026-12-09-editable-dashboard-layout](./decisions/2026-12-09-editable-dashboard-layout.md), `sf_site_settings.dashboard_layout`, Settings → Dashboard.  
**Related (also parked):** [company-dashboard-layout-plan](./company-dashboard-layout-plan.md) — keep for shape ideas; do not treat its “company before user” shipping order as live work.  
**Does not edit:** [admin-dashboard-plan](./admin-dashboard-plan.md) (history).

---

## Goal

Keep one Dashboard layout for the whole install. Document why per-user and per-company chrome are parked, what would reopen them, and how they should eventually reuse today’s `widgets[]` without rewriting the host.

---

## Chosen standing (now)

| Concern | Standing |
| --- | --- |
| **Who sees layout** | Everyone who can open `/admin` (same instance layout). |
| **Who edits** | App admin / Settings manage — today’s Customize ACL (`updateDashboardSettingsAction` → `requireAdminArea('admin.settings', 'manage')`). |
| **Storage** | Remain on `sf_site_settings.dashboard_layout`. No `sf_dashboard_layouts` side table yet. |
| **Per-user layout** | **Parked.** No `scope_kind=user` rows, no “My layout” UX, no personal reset chain. |
| **Per-company layout** | **Parked** with multi-tenant product (not a Dashboard-only side table ahead of orgs/ACL). |
| **Refresh / online window** | Stay instance-wide on site settings. |
| **Soft-refresh** | Unchanged: interval from site settings; `force-dynamic` `/admin`; no per-user layout cache key needed. |

**Rationale:** Personal and tenant layouts only pay off once “company” is a real group / ACL membership product (Core registry or a pack). Building scope keys now risks a second migration when that product lands. Instance-wide Customize already covers the admin job.

---

## Decisions documented for a later unpark (not built)

When multi-company / group ACL ships, prefer **reuse**, not a second host:

1. **Same `widgets[]` shape** — `id`, `enabled`, `order`, `sizeOverride?` from [layout-document.ts](../../../src/core/dashboard/layout-document.ts). Catalog, `resolveDashboardWidgets`, pinned `attention.rail`, soft-fail / ACL `area` unchanged.
2. **Storage** — Prefer one scoped store (likely `sf_dashboard_layouts` keyed by `(scope_kind, scope_id)`) *after* the tenant/group entity exists; migrate instance off the site-settings column in that same wave. Do not invent a parallel jsonb map on `sf_site_settings`.
3. **Precedence (illustrative for later)** — most specific membership layout → instance → catalog defaults. Exact chain follows whatever group/company ACL model is chosen then; do not hard-code `user → company → instance` until that product exists.
4. **Edit ACL** — Instance layout stays Settings manage. Personal or company layouts, if ever added, should ride the **same group/ACL membership** that can manage that tenant’s data — not a one-off Dashboard ACL.
5. **UX** — “My layout” / tenant scope on Customize only when those scopes exist. Reset = delete that scope’s row (fall back to next scope), not a second editor skin.
6. **Out forever unless product asks again** — BI / arbitrary dashboard builder; changing contribution contracts for scope.

---

## Explicitly out (this park)

- Implementing per-user or per-company layout scope.
- Introducing `sf_companies` / `sf_dashboard_layouts` “for readiness.”
- Soft-refresh or caching changes for personal layouts.
- Rewriting the instance Customize editor.
- Unparking `product:organizations` via Dashboard.

---

## Soft-refresh / caching (park note)

No change required while layout is instance-wide. Soft-refresh only polls interval + `router.refresh()`; layout comes from site settings on each server render. Per-user cache keys / Vary-by-user are out until unpark.

---

## Shared hook (only if unparked later)

If/when scope returns, the only expected host hook is a small loader such as `resolveDashboardLayoutForViewer(viewer)` that returns a `DashboardLayoutDocument | null` for `resolveDashboardWidgets({ layout })`. Do not rewrite the Customize form wholesale ahead of that product.

```mermaid
flowchart TD
  viewAdmin["/admin viewer"]
  instanceLayout["sf_site_settings.dashboard_layout"]
  catalogDefaults["catalog defaults"]
  resolve["resolveDashboardWidgets"]
  viewAdmin --> instanceLayout
  instanceLayout -->|"null"| catalogDefaults
  instanceLayout --> resolve
  catalogDefaults --> resolve
```

---

## Success check

- Live map and decision clearly say: **instance layout only**; per-user / per-company **parked**.
- Admins still edit one layout; all `/admin` viewers see it.
- No side table or personal Customize ships in this wave.
- Company layout plan is not treated as next Dashboard build work.
- Reopen condition is explicit: real tenant/group ACL product, then reuse `widgets[]` + scoped store.

---

## Slices after this park

| Slice | Deliverable | Done when |
| --- | --- | --- |
| **0 — Accept park** | This file + decision / live map / README / company-plan status | Docs only (this change) |
| **1+** | None until a multi-company / group-ACL product decision unparks layout scope | N/A |
