---
kind: decision
last_verified: 2026-12-09
---
# Decision: Editable Core Dashboard layout

**Date:** 2026-12-09

**Decision:** The Core admin Dashboard at `/admin` stays a contribution host (`platform:dashboard` + pack `admin.dashboard[]`). Instance layout lives on `sf_site_settings.dashboard_layout`. Settings → Dashboard enables/disables catalog cards and owns refresh / online window. On `/admin`, Settings manage (or app admin) gets a per-card cog for size, move up/down, and hide. `attention.rail` is pinned. Company home stays a separate Core nav group (not Dashboard cards). Layout is **instance-wide only** — every `/admin` viewer sees the same cards. Per-user / per-company layout scope is **parked** until a real multi-tenant / group-ACL product exists; when unparked they reuse the same `widgets[]` shape ([user-dashboard-layout-park](../user-dashboard-layout-park.md)).

**Status:** accepted

**Supersedes:** [admin-dashboard-plan](../admin-dashboard-plan.md) “Not in v1: user-rearrange / hide widgets” (history only — rearrange/hide are in tree).

**Constraint (one sentence an agent can follow):** Persist Dashboard enable/order/sizeOverride on `sf_site_settings.dashboard_layout`, resolve through `resolveDashboardWidgets`, enable/disable under `/admin/settings/dashboard`, and size/order/hide via the `/admin` card cog (Settings manage) — do not invent a Dashboard product pack or merge Company home into Dashboard widgets.

**Consequences:**

- Catalog stays manifest contributions; Core maps widget ids to picker groups (Core / Audience / Content / Commerce / Other).
- Null layout = all catalog cards enabled in manifest order (today’s default grid). New catalog widgets append disabled until added.
- Soft-fail, ACL `area`, and module-off soft shells stay as before after layout apply.
- Card footers use shared `DashboardCardFooter` / SoftPlaceholder `footerHref` + `footerLabel`.
- Card cog reuses Layout floating settings chrome (`ParticleSettingsPopover`); mutations via `mutateDashboardLayoutCard` + `updateDashboardLayoutCardAction`.
- Follow-on graph cards: Forms / Email / Media count-trend contributions on shared `DashboardCharts` (this slice). Deferred: Events / Marketplace trend windows.
- Per-user and per-company layout scope stay **parked** (not a near build queue): reopen only with a multi-tenant / group-ACL product; then prefer a scoped store and the same `widgets[]` — see [user-dashboard-layout-park](../user-dashboard-layout-park.md). Do not introduce `sf_dashboard_layouts` / personal Customize ahead of that product.

**Verification:** `src/core/dashboard/layout-document.test.ts`, `src/core/dashboard/resolve.test.ts`, `/admin` card cog, `/admin/settings/dashboard`, migration `0107_dashboard_layout`.

**Files to update:**

- Rule: none (Core host behavior; no new always-apply rule)
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/core/dashboard/README.md`
- Park plan: `docs/project-context/docs/user-dashboard-layout-park.md`
- History pointer: `docs/project-context/docs/admin-dashboard-plan.md`
