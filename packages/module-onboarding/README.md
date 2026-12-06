# `@starforge/module-onboarding`

Optional Onboarding pack for Starforge: recruiting workflow from invite until an active driver, training reports, and the **driver-home** particle.

- **Allowlist id:** `product:onboarding` (particle `driver-home` lives in this package)
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` Forms, Media, Email Manager, and Profiles. Those packs stay behind `@/modules/<id>/api` / `api.server` — this package does not move them. Optional Documents and Fleet edges call only `@/modules/documents/api.server` and `@/modules/fleet/api.server` (via doors). Never copy Forms answers into Onboarding tables. Lifecycle mail uses `emitEmailTrigger` on `@/modules/email-manager/api.server` only; never `getMailer()`.

Table schema stays in the host `src/modules/onboarding/schema.ts` (Drizzle glob). This package imports that schema; it does not declare `sf_onboarding_*` tables again. Migrations stay in Core (`src/core/db/migrations`). Message packs stay under `src/modules/onboarding/messages` for codegen when present. Pack CSS stays at `src/modules/onboarding/onboarding.css` (`manifest.styles`).

Local monorepo installs use `file:packages/module-onboarding`.
