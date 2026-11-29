---
kind: decision
last_verified: 2026-11-30
---
# Decision: public color follows the active skin

**Date:** 2026-11-30

**Decision:** Public module and Core particle color uses the active skin’s `--sf-*` tokens. Pack stylesheets own layout. They do not ship a brand palette, a copied page gradient, or a pack-level light/dark theme. A later skin (Airsoft Nexus) recolors those surfaces by replacing the skin tokens.

**Status:** accepted

**Supersedes:**

**Constraint (one sentence an agent can follow):** On public UI, set color with the active skin tokens (`--sf-paper`, `--sf-ink`, `--sf-line`, `--sf-primary`, `--sf-secondary`, `--sf-accent`, and their `*-strong` / `*-ink` pairs); do not hardcode a skin’s hex in a pack stylesheet.

**Consequences:**

- Skin owns the palette (`SkinTokens` → `buildSkinRootCss` on `body.sf-skin-*`).
- Social, Events, Marketplace, and other public packs keep layout in their `manifest.styles` sheet and read those variables.
- A scrim on a photo or video may mix `--sf-ink` and `--sf-paper` so a label stays readable. The media bytes are not a skin color.
- Admin stays on `--sf-admin-*`.
- Older pack rules that still use raw hex are not swept by this decision. New and edited public surfaces follow the tokens. Sweeping the leftovers is open work.

**Verification:** `src/core/skin/css-vars.ts` emits the token list; Social story viewer (`.sf-social-story-screen`) uses those variables and no pastel hex; `sf-skin-colors.mdc`.

**Files to update:**

- Rule: `.cursor/rules/sf-skin-colors.mdc`, `.cursor/rules/sf-ui-design.mdc`
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/core/skin/README.md`
