# `@starforge/module-payments`

Optional Payments pack for Starforge: cart, checkout, VAT-proof orders/invoices, coupons, merchants, and consumer fulfillment hooks.

- **Allowlist id:** `product:payments`
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` `product:email-manager`. Email Manager stays in the core tree — this package does not move it. Receipt mail uses `emitEmailTrigger` on `@/modules/email-manager/api.server` only; never `getMailer()`.

Gateway adapters, the fiscal port, and `register-online` stay in Core (`src/core/payments`). This package imports that port; it does not relocate it.

Table schema stays in the host `src/modules/payments/schema.ts` (Drizzle glob). This package imports that schema; it does not declare `sf_pay_*` tables again. Migrations stay in Core (`src/core/db/migrations`). Message packs stay under `src/modules/payments/messages` for codegen.

Local monorepo installs use `file:packages/module-payments`.
