---
kind: decision
last_verified: 2026-11-29
---
# Decision: CSS ownership layers (admin / modules / Skin)

**Date:** 2026-11-29

**Decision:** Public CSS has three ownership layers, in this order: (1) Admin Core chrome, (2) pack/module view chrome, (3) Skin brand last. Social (and other product packs) own their public view CSS via `manifest.styles`, not via Skin/outline Layout Styles and not by dumping pack layout into `styles.css`.

**Status:** accepted

**Supersedes:** the informal habit of parking all `.sf-social-*` (and similar pack) public view rules only in `src/app/(frontend)/styles.css`.

**Constraint (one sentence an agent can follow):** Put pack public view chrome in that pack’s stylesheet listed on `manifest.styles` (loaded through `@/generated/module-styles`); keep shared platform primitives and `:root` tokens in `styles.css`; keep admin structure in `core-chrome.css`; keep Skin/Pastel for brand tokens and light skin CSS only — not module layout.

**Consequences:**

- **Admin** — `src/core/admin-theme/.../core-chrome.css` owns admin structure and control chrome. Future admin “themes” stay color/shape tokens, not a second admin UI.
- **Modules** — each product pack owns its member/public view CSS (e.g. Social → `src/modules/social/social.css` + `styles: [...]` on the Social manifest). Same door as Rich Editor’s `rich-editor-chrome.css`.
- **Skin last** — Starforge Pastel (and other skins) overlay brand tokens / optional `skin.css`. Outline Layout Styles stay section width/bg/breakpoints. Neither invents Social feed layout.
- **`styles.css`** — platform `:root` defaults, shared public primitives (e.g. `.sf-public-btn`), and non-pack site chrome. Do not grow pack-specific view layouts here when the pack has a stylesheet.
- Markup and styles for a pack ship together so they cannot drift.

**Verification:** Social manifest `styles` includes `@/modules/social/social.css`; Events manifest `styles` includes `@/modules/events/events.css`; Marketplace manifest `styles` includes `@/modules/marketplace/marketplace.css`; `npm run modules:generate` lists those imports in `src/generated/module-styles.ts`; `src/app/(frontend)/styles.css` has no `.sf-social-*` / `.sf-event*` / `.sf-marketplace*` public view rules; this decision + `sf-ui-design.mdc` + Social / Events / Marketplace README Owns.

**Files to update:**

- Rule: `.cursor/rules/sf-ui-design.mdc`
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/modules/social/README.md`, `src/modules/events/README.md`, `src/modules/marketplace/README.md`
