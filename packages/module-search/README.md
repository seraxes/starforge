# `@starforge/module-search`

Optional public search pack for Starforge: `/search` page, results UI, and the layout `search` particle.

- **Allowlist id:** `product:search` (particle id `search` ships in the same package)
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

The search engine stays in Core (`src/core/content/search*`). This package does not own migrations.

Local monorepo installs use `file:packages/module-search`.
