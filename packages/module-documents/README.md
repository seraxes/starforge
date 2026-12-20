# `@seraxes/module-documents`

Optional Documents pack for Starforge: fail-closed door, subject links, templates, render, Core signature send/webhook, company-contract (in-app) flows, and account export / hide / purge.

- **Allowlist id:** `product:documents`
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` `product:media` (bytes stay in Media). Media stays in the core tree — this package does not move it. The Core signature port stays in `src/core/signatures` (DocuSign first); this package calls it and does not own DocuSign or that port.

Table schema stays in the host `src/modules/documents/schema.ts` (Drizzle glob). This package imports that schema; it does not declare the tables again. Migrations stay in Core (`src/core/db/migrations`).

Local monorepo installs use `file:packages/module-documents`.
