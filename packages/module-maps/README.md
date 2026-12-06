# `@starforge/module-maps`

Optional Maps / TacMap pack for Starforge: venue pins (`map` particle), closed live rooms (`live-map` particle), admin rooms UI, and Join / Leave / GPS ingest routes.

- **Allowlist id:** `product:maps` (particles `map` and `live-map` ship inside this package — not separate packages)
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` `product:media` (overlay MediaPicker). Media stays in the core tree — this package does not move it. Table schema stays in the host `src/modules/maps/schema.ts` (Drizzle glob). This package imports that schema; it does not declare the tables again. Migrations stay in Core (`src/core/db/migrations`). Message packs stay under `src/modules/maps/messages` for codegen.

Local monorepo installs use `file:packages/module-maps`.
