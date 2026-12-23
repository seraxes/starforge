# product:search

Layer: site pack

Status: shipped

## Owns

Public findability over **published** pages — title, slug, meta title/description — via Postgres ILIKE (no Algolia/Meilisearch). Public route `/search?q=` (404 when product off). Companion layout particle `search` (`particle-manifest.ts` → `searchModule`) — GET form to `/search`. Allowlist: `product:search` (+ particle id `search`) in `starforge.modules.json`. No pack `sf_*` tables; reads published page data through the pages / PageReads path. Runtime on/off under Site Settings → Modules. Social member search (people, groups, and post bodies on `/feed`) stays in `product:social`. This pack does not index those. Decision: [2026-12-23-social-search-owner](../../../docs/project-context/docs/decisions/2026-12-23-social-search-owner.md).

Implementation lives in [`@seraxes/module-search`](../../../packages/module-search/README.md). The search particle ships in the same package (not a second package). This folder keeps the thin manifests and host shims that re-export the package (`index` → `searchModule`, `public/SearchPage`). Local install: `file:packages/module-search` via `starforge.modules.json` → `npm run modules:sync`. The search engine stays in Core (`src/core/content/search*`). Migrations stay in Core (`src/core/db/migrations`).

## Consumes

None in `requires` / `optionalRequires`. Searches published page content (post–Payload peel: pages live in `product:pages` / `PageReadsPort`, not Payload).

## Public door

none (route + particle are manifest-driven; no `@/modules/search/api`)

## Admin surfaces

None. ACL area: none declared.

## Boot and jobs

None. When on, `/search` and the `search` particle are available.

## Known gaps

- Public tag browse routes
- Full-text ranking / Postgres `tsvector`
- Particle cog editor (placeholder/button use defaults; generic editor later)
- Older notes about Payload `tags` / `pages_rels` are historical; brochure pages are `product:pages`

## Tests

None registered in `test:unit` for this pack. Related verify script: `verify:search-query`.
