---
kind: decision
last_verified: 2026-12-03
---
# Decision: Social member URLs have their own outline

**Date:** 2026-12-03

**Decision:** Social exposes a nav view `member` with href `/feed/[handle]`. That view assigns one outline to every member URL (`/feed/[handle]` and `/feed/u/[handle]`, the same paths `memberHandleFromPathname` accepts). The page key is the pattern `feed/[handle]`. People, `/feed`, and the other Social routes keep the first-segment page key `feed`. The view is not a public menu link and cannot own the site root. Social boot registers the matcher while Social is on and clears it when Social is off.

**Status:** accepted

**Supersedes:** —

**Constraint (one sentence an agent can follow):** Member URLs take their outline from the Social `member` nav view (`feed/[handle]`); do not put that outline on People or `/feed`, and do not render the pattern href as a menu link.

Group walls (`/feed/g/[slug]`) and page walls (`/feed/p/[slug]`) no longer stay on page key `feed`. See [2026-12-15-social-group-page-layout-view](./2026-12-15-social-group-page-layout-view.md).

**Consequences:**

- Place `social-header` and the other member particles on the outline assigned to Member. People can use a layout that does not include them.
- Add the view in Navigation (it can sit under People) and assign the outline in Layouts → Assigned Menu.
- A `[param]` module href is the general mechanism. Exact module hrefs stay on `pageKeyFromPathname`.

**Verification:** `src/core/nav/layout-view.test.ts` and `src/modules/social/member-layout-view.test.ts` on `test:unit`. `npm run check:atomic` after the manifest change.

**Files to update:**

- Rule: [skin-outline-model](../skin-outline-model.md) page assignment
- Live map: [architecture-current](../architecture-current.md)
- Owner README: `src/modules/social/README.md`
