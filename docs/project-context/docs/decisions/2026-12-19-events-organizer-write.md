---
kind: decision
last_verified: 2026-12-19
---

**Date:** 2026-12-19

**Decision:** Event write uses `viewerMayEditEvent`. Staff (developer, app admin, or ACL `admin.events` edit) may edit any event. Staff Edit stays `/admin/events`. Organizer owns own events via `organizerUserId`; create stays subscription `events.manage`. Event managers are a standing team on `sf_event_organizer_managers`. Decide order: staff → `organizerUserId` → standing team → deny. A standing-team manager may write without `admin.events`. A manager without `events.manage` creates nothing.

**Status:** accepted

**Supersedes:** —

**Constraint (one sentence an agent can follow):** Event writes call `viewerMayEditEvent` in staff → organizer → standing-team order; create stays staff or `events.manage`; staff Edit stays under `/admin/events`.

**Consequences:**

- `sf_events.organizerUserId` is the owner. Empty means staff-owned. Backfill uses the first `managerUserIds` entry when present.
- `sf_event_organizer_managers` is the standing team. One assignment covers every event of that organizer. Existing `managerUserIds` copy onto that team when `organizerUserId` is set.
- `managerUserIds` stays in schema for staff and backfill. Public organizer UI does not assign per-event managers.
- Admin actions keep `requireEventsAdmin`. Shared store writes take the decide result. Public routes are later slices.
- Ordinary members stay fail-closed. Staff bypass stays additive.

**Verification:** `packages/module-events/src/edit-access.test.ts`; `npm run db:migrate` applies `0115_event_organizer_managers`.

**Files to update:**

- Rule: (none — staff bypass already covers additive admin Edit)
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/modules/events/README.md`
