# `@starforge/module-redirects`

Optional URL redirects pack for Starforge: admin CRUD, CSV import, and the Node proxy lookup hook.

- **Allowlist id:** `product:redirects`
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Table `sf_redirects` is declared once in the host `src/modules/redirects/schema.ts` (Drizzle glob). This package imports that schema; it does not declare the table again. Migrations stay in Core (`src/core/db/migrations`).

Local monorepo installs use `file:packages/module-redirects`.
