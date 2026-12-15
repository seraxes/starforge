# `@seraxes/module-social`

Optional Social pack for Starforge: member feed, friends, follows, groups, pages, stories, albums, and the **social-*** particles (friends, groups, pages, albums, stories, search, header, entity-header, intro, member-friends, member-albums) in one package.

- **Allowlist id:** `product:social` (particles stay thin host manifests that load this package)
- **Page and group header:** `social-entity-header` draws the cover, page avatar, name, and menus for `/feed/p/[slug]` and `/feed/g/[slug]`. The wall stays on the page. Pages admin “Header on the page” and Groups admin “Header on the group” default on. Turn one off when that outline already has the particle.
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Hard `requires` Profiles, Media, Rich editor, Forms, and Email Manager. Media, Forms, the rich editor, and Email Manager stay in the core tree behind `@/modules/<id>/api` / `api.server`. Profiles, Events, and Subscriptions are already packages — call them only through their public doors (`@/modules/profiles/api.server`, `@/modules/events/api`, `@/modules/subscriptions/api`). Never call `getMailer()`; Social mail uses Email Manager `emitEmailTrigger` only.

Table schema stays in the host `src/modules/social/schema.ts` (Drizzle glob). This package imports that schema; it does not declare `sf_social_*` tables again. Migrations stay in Core (`src/core/db/migrations`). Message packs stay under `src/modules/social/messages` for codegen. Pack CSS stays at `src/modules/social/social.css` (`manifest.styles`).

Local monorepo installs use `file:packages/module-social`.
