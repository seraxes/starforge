# `@starforge/module-marketplace`

Optional Marketplace pack for Starforge: classifieds categories, listings, saves, inquiries/offers, ratings, optional listing fee, dashboard counts, and Social feed share.

- **Allowlist id:** `product:marketplace`
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` Payments, Profiles, Media, and Email Manager. Media and Email Manager stay in the core tree behind `@/modules/<id>/api` / `api.server`. Payments and Profiles are already packages — call them only through `@/modules/payments/api` and `@/modules/profiles/api.server`. Social and Subscriptions are optional; Social stays behind its public door (do not move Social). Call Subscriptions through `@/modules/subscriptions/api`. Never call `getMailer()`.

Table schema stays in the host `src/modules/marketplace/schema.ts` (Drizzle glob). This package imports that schema; it does not declare `sf_marketplace_*` tables again. Migrations stay in Core (`src/core/db/migrations`). Message packs stay under `src/modules/marketplace/messages` for codegen. Pack CSS stays at `src/modules/marketplace/marketplace.css` (`manifest.styles`).

Local monorepo installs use `file:packages/module-marketplace`.
