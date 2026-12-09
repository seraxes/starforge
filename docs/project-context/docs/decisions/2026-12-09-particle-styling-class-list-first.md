---
kind: decision
last_verified: 2026-12-09
---
# Decision: Particle styling — class list first, then advanced controls

**Date:** 2026-12-09

**Decision:** For layout particles, the first approach to public styling is to expose stable CSS class hooks in the particle config popup (listed before the Particle CSS editor) so admins style via Particle CSS. Listed classes should mainly be that particle’s **buttons, texts, and similar chrome** (one canonical class per control). Color pickers and other advanced typed style controls are a second option and are added only when the owner explicitly asks for them. Do **not** backfill class lists or restyle hooks onto existing particles unless the owner asks; apply this approach when building or explicitly updating a particle. Existing typed style controls already in tree (e.g. Logo text color) stay.

**Status:** accepted

**Supersedes:** none

**Constraint (one sentence an agent can follow):** When building or explicitly updating a particle’s look, list that particle’s button/text chrome hooks in `PARTICLE_CSS_CLASS_HINTS` above Particle CSS; do not backfill existing particles or add new color pickers / advanced style controls unless the owner asks.

**Consequences:**

- **First (when asked / on new particle work):** Stable public classes on particle buttons / texts / role chrome + a row in `src/app/(frontend)/admin/layouts/particle-css-class-hints.ts` so the layout cog lists them above Particle CSS. Default look may still use `--sf-*` skin tokens; the list is for **override hooks**.
- Prefer one canonical class per control. Do not list shared chrome that only repeats the base button look (e.g. `.sf-consent-banner-btn*`) or duplicate aliases.
- Do **not** sweep existing particles (Menu, Logo, Copyright, …) to add class lists or rename classes unless the owner asks for that particle.
- **Second (explicit only):** New typed color pickers / advanced style controls — only when the owner asks. Do not invent them unprompted. Do not rip out existing typed style fields (Logo text color, …).
- Default chrome still ships in the owning stylesheet (`particles.css`, pack `manifest.styles`, or `styles.css` for shared consent chrome). Instance overrides stay Particle CSS until advanced controls are requested.
- Reference already done: `cookie-settings` (this change).

**Verification:** Cookie-settings particle config popup shows class hints before Particle CSS (`particle-css-class-hints.ts` + `ParticleAttributesEditor`); this decision + `sf-ui-design.mdc` + Core particles README.

**Files to update:**

- Rule: `.cursor/rules/sf-ui-design.mdc`
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/core/modules/particles/README.md`
- Prefs: `docs/project-context/preferences.md`
