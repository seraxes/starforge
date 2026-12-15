---
kind: decision
last_verified: 2026-12-15
---
# Decision: Social group and page URLs have their own outlines

**Date:** 2026-12-15

**Decision:** Social exposes nav view `group` with href `/feed/g/[slug]` and nav view `page` with href `/feed/p/[slug]`. `group` assigns one outline to every group wall. `page` assigns one outline to every social page wall (`/feed/p/[slug]`, including id, handle, and retired handle on that path). The page keys are the patterns `feed/g/[slug]` and `feed/p/[slug]`. Directories `/feed/groups` and `/feed/pages`, People, `/feed`, and the other Social routes keep the first-segment page key `feed`. The page wizard no longer stays on `feed`. See [2026-12-15-social-page-wizard-layout-view](./2026-12-15-social-page-wizard-layout-view.md). The views are not public menu links and cannot own the site root. Social boot registers the matchers while Social is on and clears them when Social is off.

**Status:** accepted

**Supersedes:** the clause in [2026-12-03-social-member-layout-view](./2026-12-03-social-member-layout-view.md) that left `/feed/g/[slug]` and `/feed/p/[slug]` on page key `feed`. Member URLs are unchanged.

**Constraint (one sentence an agent can follow):** Group walls take their outline from the Social `group` nav view (`feed/g/[slug]`) and page walls from `page` (`feed/p/[slug]`); do not put those outlines on the directories, the page wizard, People, or `/feed`, and do not render the pattern hrefs as menu links.

**Consequences:**

- Add each view in Navigation (Group under Groups, Page under Pages) and assign the outline in Layouts → Assigned Menu.
- A `[param]` module href stays the mechanism. Exact module hrefs, including `/feed/groups` and `/feed/pages`, stay on `pageKeyFromPathname`.

**Verification:** `packages/module-social/src/group-page-layout-view.test.ts` and `src/core/nav/layout-view.test.ts` on `test:unit`. `npm run check:atomic` after the manifest change.

**Files to update:**

- Rule: [skin-outline-model](../skin-outline-model.md) page assignment
- Live map: [architecture-current](../architecture-current.md)
- Owner README: `src/modules/social/README.md`
