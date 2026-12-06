# `@starforge/module-pwa`

Optional Progressive Web App pack for Starforge: installable Web App Manifest, admin knobs, and Serwist service-worker registration.

- **Allowlist id:** `product:pwa`
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` `product:media` (MediaPicker icon override). Media stays in the core tree — this package does not move it. Serwist wiring stays in the host (`next.config.ts`, `src/sw.ts`). Migrations stay in Core (`src/core/db/migrations`).

Local monorepo installs use `file:packages/module-pwa`.
