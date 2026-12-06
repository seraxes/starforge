# `@starforge/module-audit`

Optional company audit **reader** for Starforge: filtered UI, CSV export, and the extra activity rows gated by `product:audit`.

- **Allowlist id:** `product:audit`
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

The Core table and writer stay in Core (`sf_admin_audit`, `recordAdminAudit`). This package does not own migrations.

Local monorepo installs use `file:packages/module-audit`.
