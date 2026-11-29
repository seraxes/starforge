---
kind: decision
last_verified: 2026-11-29
---
# Decision: CSS ownership layers (admin / modules / Skin)

**Date:** 2026-11-29

**Decision:** Public CSS has these ownership layers, in this order: (1) Admin Core chrome, (2) Core builtin particles (`particles.css`), (3) pack/module view chrome, (4) Skin brand last. Social (and other product packs) own their public view CSS via `manifest.styles`, not via Skin/outline Layout Styles and not by dumping pack layout into `styles.css`. Core builtin particles own their chrome in one always-on sheet — loaded once per type family, never per placement.

**Status:** accepted

**Supersedes:** the informal habit of parking all `.sf-social-*` (and similar pack) public view rules only in `src/app/(frontend)/styles.css`; parking Core Menu/Logo/Account menu chrome only in `styles.css`.

**Constraint (one sentence an agent can follow):** Put pack public view chrome in that pack’s stylesheet listed on `manifest.styles` (loaded through `@/generated/module-styles`); put Core builtin particle chrome in `src/core/modules/particles/particles.css` (imported once from the frontend layout); keep shared platform primitives and `:root` tokens in `styles.css`; keep admin structure in `core-chrome.css`; keep Skin/Pastel for brand tokens and light skin CSS only — not module layout.

**Consequences:**

- **Admin** — `src/core/admin-theme/.../core-chrome.css` owns admin structure and control chrome. Future admin “themes” stay color/shape tokens, not a second admin UI.
- **Core particles** — `src/core/modules/particles/particles.css` owns builtin particle chrome (Menu, Logo, Site Header/SiteNav, Account menu, Locale Switcher, Copyright, Spacer, Custom empty/js-stub, Login, Core footer Social links). Loaded once from `layout.tsx`. Multiple placements of the same particle share those rules; instance differences use config → classes / `data-*`. Not a sheet per placement. Not via pack `manifest.styles`.
- **Modules** — each product pack owns its member/public view CSS (e.g. Social → `src/modules/social/social.css` + `styles: [...]` on the Social manifest). Same door as Rich Editor’s `rich-editor-chrome.css`. Pack particles ride that pack sheet.
- **Skin last** — Starforge Pastel (and other skins) overlay brand tokens / optional `skin.css`. Outline Layout Styles stay section width/bg/breakpoints. Neither invents Social feed layout.
- **`styles.css`** — platform `:root` defaults, shared public primitives (e.g. `.sf-public-btn`), layout grid alignment/pad presets, and leftover non-pack site chrome. Do not grow Core particle or pack-specific view layouts here when those owners have a stylesheet.
- Markup and styles for a pack (or Core particle family) ship together so they cannot drift.

**Verification:** Frontend layout imports `@/core/modules/particles/particles.css`; Social manifest `styles` includes `@/modules/social/social.css`; Events manifest `styles` includes `@/modules/events/events.css`; Marketplace manifest `styles` includes `@/modules/marketplace/marketplace.css`; `npm run modules:generate` lists those pack imports in `src/generated/module-styles.ts`; `styles.css` has no Core `.sf-menu` / `.site-nav` / `.sf-account-menu*` particle chrome; Social `social.css` does not own bare Core footer `.sf-social` / `.sf-social-list` / `.sf-social-link`; this decision + `sf-ui-design.mdc` + Core particles / Social / Events / Marketplace README Owns.

**Files to update:**

- Rule: `.cursor/rules/sf-ui-design.mdc`
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/core/modules/particles/README.md`, `src/modules/social/README.md`, `src/modules/events/README.md`, `src/modules/marketplace/README.md`
