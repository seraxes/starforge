# Core particles

Builtin layout particles (Menu, Logo, Site Header, Account menu, Locale Switcher, Copyright, Spacer, Social footer links, Custom, Login, page-content).

The default layout Logo particle uses `/brand/starforge-logo.svg` (`public/brand/starforge-logo.svg`).

## Owns

### Public view CSS

- **`particles.css`** — Core builtin particle chrome (`.sf-menu*`, `.site-nav*`, `.sf-logo*`, `.sf-account-menu*`, `.sf-locale-switcher*`, `.sf-copyright*`, `.sf-spacer`, `.sf-login-particle`, Custom empty/js-stub, Core footer `.sf-social` / `.sf-social-list` / `.sf-social-link`).
- Loaded **once** from the frontend layout (`import '@/core/modules/particles/particles.css'`). Not per placement; not via pack `manifest.styles`.
- Multiple instances of the same particle share the same rules; instance differences use config → classes / `data-*` (e.g. `sf-menu-vertical`).
- Pack particles (Events list, Social friends, Form, …) stay on that pack’s stylesheet.

### Particle styling (layout cog)

1. **First (new work or explicit update only):** one canonical public class per particle **button / text / similar control**, listed in the config popup **before** Particle CSS (`PARTICLE_CSS_CLASS_HINTS` → `ParticleAttributesEditor`). Defaults may still use `--sf-*` tokens; the list is for override hooks. Do not list shared generic chrome or aliases. Do **not** backfill existing particles unless asked.
2. **Second (explicit only):** **new** color pickers / advanced typed style controls — only when the owner asks. Existing typed style fields (e.g. Logo text color) stay.

Reference already done: `cookie-settings` (consent pack). Decision: [particle styling class list first](../../../../docs/project-context/docs/decisions/2026-12-09-particle-styling-class-list-first.md).

Decision: [CSS ownership layers](../../../../docs/project-context/docs/decisions/2026-11-29-css-ownership-layers.md).
