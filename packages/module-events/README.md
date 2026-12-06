# `@starforge/module-events`

Optional Events pack for Starforge: venues, registration, ticket tiers, parties, and the **event-*** particles (list, upcoming, calendar, featured, mini-calendar, detail, countdown) in one package.

- **Allowlist id:** `product:events` (particles stay thin host manifests that load this package)
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` Forms, Media, Rich editor, Payments, Profiles, and Maps. Forms, Media, and the rich editor stay in the core tree behind `@/modules/<id>/api` / `api.server`. Payments, Profiles, and Maps are already packages — call them only through `@/modules/payments/api`, `@/modules/profiles/api.server`, and `@/modules/maps/api`. Social is optional via its public door / soft load. Lifecycle mail uses Email Manager (`emitEmailTrigger` / `enqueueEmailBroadcast`) only; never `getMailer()`.

Table schema stays in the host `src/modules/events/schema.ts` (Drizzle glob). This package imports that schema; it does not declare `sf_events_*` / `sf_venues` tables again. Migrations stay in Core (`src/core/db/migrations`). Message packs stay under `src/modules/events/messages` for codegen. Pack CSS stays at `src/modules/events/events.css` (`manifest.styles`).

Local monorepo installs use `file:packages/module-events`.
