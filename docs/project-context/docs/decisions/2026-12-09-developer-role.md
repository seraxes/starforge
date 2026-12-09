---
kind: decision
last_verified: 2026-12-09
---
# Decision: first-class developer role

**Date:** 2026-12-09

**Decision:** Ship `role=developer` as a first-class app role. Developer is fullest access (full backend plus Environment / developer-only script fields). Administrator (`role=admin`) is full backend except Environment. The owner remains the first address on `STARFORGE_DEVELOPER_ADMIN_EMAILS` and is a developer (bootstrap sets `role=developer`). Only a current developer may assign or remove `role=developer` in Users; ordinary admins may set `admin` / `member` for non-developers / non-owners. Owner delete-protection and the install-plan delete matrix stay deferred.

**Status:** accepted

**Supersedes:** The “no `role=developer` yet / email overlay only” Facts on [2026-11-22-staff-bypass-limits](./2026-11-22-staff-bypass-limits.md). Does not withdraw developer > admin for Environment from that decision.

**Constraint (one sentence an agent can follow):** Treat `role=developer` as staff for ownership/`isAppAdmin`; gate Environment with `userIsDeveloperAdmin`; only developers may assign the developer role; owner stays first developer-list email.

**Consequences:**

- Users role select offers `member` / `admin` / `developer`.
- `userIsAppAdmin` includes `admin` and `developer` (and bootstrap emails).
- `userIsDeveloperAdmin` is true for `role=developer`, or developer-list email, or empty list outside production.
- Signup / session promote: developer list wins over admin-only list.
- Owner delete / ban matrix and recovery secret stay later work.

**Verification:** `tsx --test src/core/auth/permissions.test.ts src/core/auth/developer-admin.test.ts src/core/auth/role-assign.test.ts`; Users UI shows `developer`; Environment opens for `role=developer`.

**Files to update:**

- Rule: `.cursor/rules/sf-staff-bypass.mdc`
- Live map: Staff bypass accepted-transitions row
- Owner README: `src/core/auth/README.md`
