# `@seraxes/module-consent`

Cookie consent banner, choices panel, and `sf-consent` preference helpers for Starforge.

- **Allowlist id:** `product:consent`
- **UI:** Essential / Customize / Accept all; choices panel (Necessary locked, Analytics); Cookie settings reopen via `cookie-settings` layout particle
- **Particle CSS hooks (listed in layout cog):** `.sf-consent-btn-settings`, `.sf-consent-settings-icon`, `.sf-consent-settings-label`, `.sf-consent-btn-essential`, `.sf-consent-btn-customize`, `.sf-consent-btn-accept`, `.sf-consent-btn-cancel`, `.sf-consent-btn-save` (shared `.sf-consent-banner-btn*` / `.sf-consent-settings-btn` alias not listed)
- **Host adapter:** app keeps `src/modules/consent/public/ConsentShell.tsx` (banner) + `cookie-settings` particle (reopen)
- **Install:** `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)
