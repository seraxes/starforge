---
kind: reference
last_verified: 2026-12-19
---
# npm audit overrides

`package.json` `overrides` pin transitive high findings without removing optional packs:

| Override | Reason |
| --- | --- |
| `drizzle-orm@0.45.4` | GHSA-gpj5-g38j-94v9 SQL identifier injection fix. |
| `happy-dom@21.0.4` | `@payloadcms/richtext-lexical` / Lexical headless chain; optional editor pack stays installed. |
| `sharp@0.35.6` | libvips / librsvg advisories on the image pipeline. |
| `cross-spawn@7.1.2` | GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, and GHSA-w3gc-668g-rf8f Windows command / argument injection. `cross-env` and `eslint` still resolve 7.0.6; 7.1.2 is the patched 7.x line (`cross-spawn@8` is ESM-only). |
| `dompurify@3.5.1` | GHSA-qm7q-q8h9-jg8q and GHSA-hrxw-jjj6-2g2j SAFE_FOR_TEMPLATES bypass. `isomorphic-dompurify@4.6.0` still depends on `^3.4.17`. |
| `ws@8.23.4` | GHSA-37g9-w4hg-h9qr unbounded automatic pong DoS. `happy-dom@21.0.4` still depends on `^8.21.0`. |
| `@serwist/*` → `zod@4.6.7` | Nested Serwist zod below 4.6.6; root dependency already `^4.6.7`. |

