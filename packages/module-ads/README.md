# `@seraxes/module-ads`

Optional Ads pack for Starforge: ad packages, credit balances, placements, campaigns, and account export / hide / purge.

- **Allowlist id:** `product:ads`
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` Social, Email Manager, Forms, Subscriptions, and Payments. Email Manager and Forms stay in the core tree behind `@/modules/<id>/api` / `api.server`. Social, Subscriptions, and Payments are already packages — call them only through `@/modules/social/api`, `@/modules/subscriptions/api`, and `@/modules/payments/api`. Do not move those packs. Never call `getMailer()`. Payments charges; this pack does not own cart, checkout, or coupon tables.

Table schema stays in the host `src/modules/ads/schema.ts` (Drizzle glob). This package imports that schema; it does not declare `sf_ads_*` tables again. Migrations stay in Core (`src/core/db/migrations`).

Local monorepo installs use `file:packages/module-ads`.
