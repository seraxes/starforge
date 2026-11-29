---
kind: reference
last_verified: 2026-11-29
---
# npm audit overrides

`package.json` `overrides` pin transitive high findings without removing optional packs:

| Override | Reason |
| --- | --- |
| `drizzle-orm@0.45.4` | GHSA-gpj5-g38j-94v9 SQL identifier injection fix. |
| `happy-dom@21.0.4` | `@payloadcms/richtext-lexical` / Lexical headless chain; optional editor pack stays installed. |
| `sharp@0.35.6` | libvips / librsvg advisories on the image pipeline. |
| `@serwist/*` → `zod@4.6.7` | Nested Serwist zod below 4.6.6; root dependency already `^4.6.7`. |