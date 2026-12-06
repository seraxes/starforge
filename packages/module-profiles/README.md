# `@starforge/module-profiles`

Optional Profiles pack for Starforge: member persona / identity, per-field privacy, account doors, member editor, public `/u/[handle]`, and admin settings.

- **Allowlist id:** `product:profiles`
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` `product:media` and `product:forms`. Media and Forms stay in the core tree — this package does not move them. Optional `product:maps` for the map pin field; call `@/modules/maps/api` only (Maps is already `@starforge/module-maps`).

Table schema stays in the host `src/modules/profiles/schema.ts` (Drizzle glob). This package imports that schema; it does not declare `sf_profiles` again. Migrations stay in Core (`src/core/db/migrations`). Message packs stay under `src/modules/profiles/messages` for codegen.

Local monorepo installs use `file:packages/module-profiles`.
