# `@starforge/module-subscriptions`

Optional Subscriptions pack for Starforge: plan catalog, periods, entitlements, group sync, and the **subscription-plans** particle.

- **Allowlist id:** `product:subscriptions` (particle `subscription-plans` lives in this package)
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` Payments, Email Manager, Forms, and Profiles. Those packs stay behind `@/modules/<id>/api` / `api.server` — this package does not move them. Lifecycle mail uses `emitEmailTrigger` on `@/modules/email-manager/api.server` only; never `getMailer()`.

Payments charges and snapshots. This pack grants entitlements. Do not put cart, checkout, coupons, or gateway code here.

Table schema stays in the host `src/modules/subscriptions/schema.ts` (Drizzle glob). This package imports that schema; it does not declare `sf_sub_*` tables again. Migrations stay in Core (`src/core/db/migrations`). Message packs stay under `src/modules/subscriptions/messages` for codegen.

Local monorepo installs use `file:packages/module-subscriptions`.
