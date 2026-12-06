# `@starforge/module-lexical-editor`

Optional Payload Lexical editor pack for Starforge. TipTap (`product:rich-editor`) stays the default body editor.

- **Allowlist id:** `product:lexical-editor`
- **Install:** listed in `starforge.modules.json` → `npm run modules:sync`
- **Publish:** GitHub Packages (`publishConfig.registry`)

Keeps `@payloadcms/richtext-lexical` available for legacy Lexical JSON and opt-in Lexical field configs. Does not delete stored Lexical JSON when the pack is off. No pack-owned migrations.

Local monorepo installs use `file:packages/module-lexical-editor`.
