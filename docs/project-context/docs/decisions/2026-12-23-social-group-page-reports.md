---
kind: decision
last_verified: 2026-12-23
---
# Decision: Social group and page reports

**Date:** 2026-12-23

**Decision:** Social reports may name a group or a page. `sf_social_reports` stores additive nullable `groupId` and `pageId`. A row names exactly one of a post, a story, a member, a group, or a page. Resolve Remove deletes that group or page. Reports stay in Social.

**Status:** accepted

**Supersedes:** the open “Groups and pages still have no Report control” line on the live map, and the B3 note that group and page reports were left out.

**Constraint (one sentence an agent can follow):** Keep group and page abuse flags on `sf_social_reports` with exactly one target; Remove on resolve deletes that group or page.

**Consequences:**

- A member can report a group or page they can open. The owner is refused (`self`). A missing target is `no_group` or `no_page`. A draft the viewer cannot open is `cannot_view`.
- One open row per reporter and target. A second flag updates that row.
- `/admin/social/reports` lists group and page rows. Hide / Remove / Ban by type stays: Hide staff-hides a post or comment, Remove deletes a story, group, or page, Ban sets `bannedAt`.
- Group or page delete closes open reports on that target. Post delete still keeps report rows.
- Staff bypass stays additive. There is no `product:reports`.

**Verification:** `packages/module-social/src/reports.test.ts`, `packages/module-social/src/reports-store.test.ts`, `src/modules/social/schema.ts` (`sf_social_reports`), migration `0133_social_group_page_reports`.

**Files to update:**

- Rule: none — reports stay in Social under the existing comments/reports ownership
- Live map: [architecture-current](../architecture-current.md) Social group and page reports
- Owner README: `src/modules/social/README.md`
