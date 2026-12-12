---
kind: decision
last_verified: 2026-12-12
---

# Decision: Modules Install enables the pack (no second hide switch)

**Date:** 2026-12-12

**Decision:** After Settings → Modules Install (allowlist + sync + generate), an allowlisted pack is **on** for admin nav, Navigation module options, and public doors unless Site Settings stores an explicit `moduleToggles[id]=false`. There is no separate Modules hide switch. Default-pack stubs that are allowlisted but not shipped (`product:posts`, `product:draft-preview`) stay off until their slice lands.

**Status:** accepted

**Supersedes:** The reading of [2026-12-07-modules-admin-install](./2026-12-07-modules-admin-install.md) that left `defaultEnabled: false` packs (e.g. Social) installed on disk but invisible in admin nav and Navigation after Install. Manifest `defaultEnabled: false` remains a catalog hint for stubs and for docs; it does not keep an allowlisted optional pack off after M4.

**Constraint (one sentence an agent can follow):** When a pack id is allowlisted, treat it as enabled for admin nav and Navigation unless the site stores an explicit false toggle; do not require a second Modules hide switch after Install.

**Consequences:**

- Install Social (and its particles) → Social admin group and Navigation module views appear after restart / settings heal.
- Remove drops the id from the allowlist; generate omits it; nav contributions go away.
- Explicit `moduleToggles[id]=false` still parks a pack that remains allowlisted (escape hatch / SQL).
- `product:posts` and `product:draft-preview` stay off while allowlisted stubs.

**Verification:** `src/core/settings/module-catalog-defaults.test.ts`; `isCatalogModuleEnabled` / `mergeMissingCatalogModuleDefaults` in `src/core/settings/module-catalog.ts`.

**Files to update:**

- Rule: none (install door behavior)
- Live map: `docs/project-context/docs/architecture-current.md` (Modules install row)
- Owner README: `src/core/modules/README.md`
