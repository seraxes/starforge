---
kind: decision
last_verified: 2026-12-15
---
# Decision: Social page wizard has its own outline

**Date:** 2026-12-15

**Decision:** Social exposes nav view `page-wizard` with href `/feed/pages/new/[step]`. That view assigns one outline to every page wizard route: `/feed/pages/new`, `/feed/pages/new/[step]`, `/feed/pages/d/[id]`, and `/feed/pages/d/[id]/[step]`. The page key is the pattern `feed/pages/new/[step]`. The pages directory `/feed/pages`, page walls `/feed/p/[slug]`, People, `/feed`, and the group create form on `/feed/groups` keep their current page keys. The view is not a public menu link and cannot own the site root. Social boot registers the matcher while Social is on and clears it when Social is off. The page wizard and the group create form are a full-screen layer over the site chrome, the same presentation as the story creator (fixed viewport, portaled to the document body). From 768px up the page wizard shows the current step in a column about 22rem on the left and the live page header (cover, avatar, name, description) in the rest. Below 768px a compact preview about 7.5rem sits above the step; Preview opens that same header over the step and leaves the step mounted. Group create opens that same full-screen layer from `/feed/groups` and stays on page key `feed`.

**Status:** accepted

**Supersedes:** the clause in [2026-12-15-social-group-page-layout-view](./2026-12-15-social-group-page-layout-view.md) that left `/feed/pages/new` and `/feed/pages/d/…` on page key `feed`. Group and page wall outlines are unchanged.

**Constraint (one sentence an agent can follow):** Page wizard routes take their outline from the Social `page-wizard` nav view (`feed/pages/new/[step]`); do not put that outline on `/feed/pages`, page walls, People, or `/feed`, and do not render the pattern href as a menu link.

**Consequences:**

- Add the view in Navigation under Pages and assign the outline in Layouts → Assigned Menu. The creator covers the viewport. The two regions are wizard chrome, not particles.
- Group create opens the same full-screen layer from the directory. It does not add a `group-wizard` nav view.

**Verification:** `packages/module-social/src/group-page-layout-view.test.ts` on `test:unit`. `npm run check:atomic` after the manifest change.

**Files to update:**

- Rule: [skin-outline-model](../skin-outline-model.md) page assignment
- Live map: [architecture-current](../architecture-current.md)
- Owner README: `src/modules/social/README.md`
