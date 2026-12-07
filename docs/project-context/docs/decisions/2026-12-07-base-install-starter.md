---
kind: decision
last_verified: 2026-12-07
---

# Base install starter

**Date:** 2026-12-07

**Decision:** A base install includes a default logo, one published welcome page, and one primary menu item. That starter is not `npm run seed`.

**Status:** accepted

**Supersedes:**

**Constraint (one sentence an agent can follow):** After migrate, the installer runs `npm run starter` (logo at `/brand/starforge-logo.svg`, published page slug `home`, Main menu item Welcome as the site root when the site is still empty); it must not run `npm run seed` or set `STARFORGE_ALLOW_PRODUCTION_SEED`, and a later run must not rewrite an existing page or menu.

**Consequences:** The default layout navigation is Logo + Menu + Site header with the brand hidden. Demo users and the extra brochure pages stay on `npm run seed`, which production still refuses. `install.sh update` does not run the starter.

**Verification:** `src/core/starter/plan.test.ts` (empty site plans a page and menu; an applied marker and existing pages or menu items do not). Installer plans in `scripts/install-configure.test.ts` and `scripts/install-browser-run.test.ts`.

**Files to update:**

- Rule: (none — this is install content, not a new pack boundary)
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/modules/pages/README.md`, `src/core/modules/README.md`
