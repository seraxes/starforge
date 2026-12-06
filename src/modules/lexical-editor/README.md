# product:lexical-editor

Layer: site pack

Status: built-default-off

## Owns

Optional **Payload Lexical** editor pack. Keeps `@payloadcms/richtext-lexical` available without being the default body editor (default is TipTap via `product:rich-editor`). Exports `pagesLexicalEditor` for opt-in Lexical fields. Settings route shim under admin. No `sf_*` tables. `defaultEnabled: false` — off unless the installer chooses it. Do not delete stored Lexical JSON when this pack is off.

Implementation lives in [`@starforge/module-lexical-editor`](../../../packages/module-lexical-editor/README.md). This folder keeps the thin manifest and host shims that re-export the package (`api`, `api.server`, `admin/LexicalEditorSettingsPage`). Local install: `file:packages/module-lexical-editor` via `starforge.modules.json` → `npm run modules:sync`. Migrations stay in Core (`src/core/db/migrations`).

## Consumes

None in `requires` / `optionalRequires`. Depends on `@payloadcms/richtext-lexical` as a library (host peer).

## Public door

- `@/modules/lexical-editor/api` — `pagesLexicalEditor`
- `@/modules/lexical-editor/api.server` — `LEXICAL_EDITOR_MODULE_ID`, `isLexicalEditorEnabled`

Do not import package internals from Pages or other packs; use these doors.

## Admin surfaces

- `/admin/lexical-editor/settings` (route shim → package page)
- Toggle: Site Settings → Modules (`defaultEnabled: false`)
- ACL: none beyond module toggle / settings route

## Boot and jobs

None.

## Known gaps

- Default editing stays TipTap (`product:rich-editor`); Lexical is legacy / opt-in.
- Public `RichText` still accepts legacy Lexical JSON so published pages do not blank when this module is off.

## Tests

None registered in `test:unit` for this pack. Related Core: `src/core/content/lexical-to-html.test.ts`.
