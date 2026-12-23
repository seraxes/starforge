# product:pages

Layer: site pack

Status: shipped

Editorial pages for the public site. Not Core. The content manager is this pack. `/cms` redirects to `/admin`.

## Owns

Brochure pages, drafts, the last 20 version snapshots, `/admin/pages`, page categories, and page tags — tables `sf_pages`, `sf_pages_categories`, `sf_pages_tags`, `sf_pages_page_tags`, `sf_pages_versions`. Status is `draft`, `published`, or `unpublished`. Only `published` is public. Each page stores `created_at`, `published_at` (stamped on publish, kept after unpublish), `created_by_user_id`, and `published_by_user_id` (plain `sf_users` ids, no cross-schema FK). Names resolve at read time. One category per page (`category_id`). Tags stay many-to-many. Slug is shared across locales, including `home`. Title, body, and SEO copy use LocaleInput and `data/content-locales/{locale}/pages/{id}.json`. The default-locale scalars stay on the row. Body is TipTap HTML.

**Shipped admin:** List (status, category, tag, updated filters; 10/20/50 per page; created, published, creator, publisher columns), category column, sticky tags side panel, `/admin/pages/categories` (add / edit / delete), tag add/rename/delete, create, edit, delete, save draft, publish, unpublish, and version restore on `/admin/pages`. The body HTML source fills the remaining window, keeps that height after save, resizes from the SE grip, and opens in a floating window from **Open in window**. Preview links to `/{locale}/preview/{slug}` and back to `/admin/pages/{id}`. Public pages show the created and published dates with creator and publisher names.

**Nav ids:** Binds store the text page id (uuid).

**Migration:** `0046_pages_payload_cutover` added `payload_legacy_id` and `sf_pages_versions` for rows copied before the CMS schema was removed. `npm run db:migrate` no longer copies that schema. It drops a leftover `payload` schema when one is still present.

## Consumes

- **`product:rich-editor`** — TipTap `preset="full"`, `sanitizeRichHtml` on save
- **`product:media`** — `meta.mediaId` text, MediaPicker
- **`product:social`** (`optionalRequires`; via `loadModuleDoor('social-api-server')` / soft-import) — after a successful save with `status=published`, Pages calls `publishActivity` (`page.published`) with a title / href / meta-media snapshot. Public CMS pages soft-mount Social’s shared comment controls (`HostConversationMount`); Social off → no form and no error. Pages exposes `viewerMayAccessPageConversation` / `viewerMayModeratePageConversation` on `pages-api` for Social’s host gates. No static import of Social store / schema / actions.
- Core Nav binds a page id; Core locale host
- `PageReadsPort` stays the only public read API for published slug, draft preview, search, and sitemap summaries. Pack off → empty reads

## Public door

- `@/modules/pages/api` — `PAGE_VERSION_KEEP`, `isPageStatus`
- `@/modules/pages/api.server` — `createPagesPageReads`, `deletePage`, `findNavPageByLegacyId`, `findNavPageBySlug`, `findPageById`, `findPageBySlug`, `listNavPageOptions`, `listPages`, `loadPageLocaleMaps`, `savePage`

Core does not import this pack. `getPageReads()` and Nav load the `pages-api` door from the generated registry when the module is enabled. Door id: `pages-api` → `api.server`.

## Admin surfaces

- `/admin/pages`, `/admin/pages/categories`, `/admin/pages/new`, `/admin/pages/[pageId]`
- Preview: `/{locale}/preview/{slug}`
- ACL area: `pages`

## Boot and jobs

None.

## Base install

`npm run starter` (the installer, after migrate) creates one published page, slug `home`, title Welcome, when the site has no pages and the Main menu is empty. A later run does not rewrite that page. Demo brochure pages stay on `npm run seed`.

## Known gaps

- One-shot Payload cutover migration already shipped; leftover Payload schema cleanup is migrate’s job

## Tests

- `publish-social-activity.test.ts` — activity card notify after publish (door soft-fail; registered in `test:unit`).
