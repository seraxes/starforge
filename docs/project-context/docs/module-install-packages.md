---
kind: reference
last_verified: 2026-12-06
---
# Module install: Core + GitHub Packages

**Target (2026-11-10):** the installer is this flow. A site download contains the host plus the packs that were chosen. Unchosen modules are not on disk. See [architecture-current](./architecture-current.md). The published core package is `@starforge/core` (`npm run pack:core`): default pack only (Core, Media, Forms, Pages, Email Manager, rich editor, Consent as `file:packages/module-consent`). Optional packs are separate `@starforge/module-*` packages. TipTap (`product:rich-editor`) stays in the core tree; Lexical is the optional package.

How Starforge stays modular at **install time** without conflating that with runtime toggles.

## Install mechanism (do not mix with architecture tiers)

Architecture placement (Core host, base modules, advanced modules, Hero) is [sf-architecture](../../../.cursor/rules/sf-architecture.mdc). The three rows below are only how a chosen pack gets onto disk.

| Layer | When | Mechanism | Effect |
| --- | --- | --- | --- |
| **1. Install / sync** | Setup or deploy | `starforge.modules.json` → `npm run modules:sync` | Adds/removes `@starforge/module-*` deps (GitHub Packages or local `packages/`) so unused packs are not on disk |
| **2. Generate** | `predev` / `prebuild` | `npm run modules:generate` | Writes `src/generated/module-registry*.ts` with `import()` loaders only for allowlisted ids |
| **3. Runtime toggle** | Admin | Site Settings → **Modules** | On/off for *installed* packs — nav, palette, public render. Does **not** uninstall code |

Mental model for operators:

1. Download **`@starforge/core`** (not a git clone) and unpack it
2. Choose optional modules (edit JSON or `npm run modules:wizard`)
3. Sync pulls **only** those packages from GitHub Packages
4. Migrate, seed, run
5. Optionally disable an installed module in Site Settings without a rebuild

Local monorepo development keeps every `packages/module-*` on `file:` and does **not** set `STARFORGE_MODULE_SOURCE=registry`.

## Why GitHub Packages (not git-clone per module)

| Concern | Packages | Per-module git clone |
| --- | --- | --- |
| Version pin | semver + lockfile | commit SHAs / branches |
| Auth | `NODE_AUTH_TOKEN` → `npm.pkg.github.com` | deploy keys per repo |
| Lean image | `npm ci` only listed deps | sparse checkouts / submodules |
| Tooling | same as npm | custom scripts |

Private registry: **GitHub Packages** under the `@starforge` scope. See root `.npmrc.example`.

## Allowlist file

[`starforge.modules.json`](../../../starforge.modules.json):

- `flavor` — active preset name (`core`, `lean`, …)
- `presets` — named id lists; generate/sync use `presets[flavor]` when present
- `modules` — fallback list when the flavor has no preset
- `registryPackages` — map allowlist id → npm package (`name`, `version`, `localPath`)

Override for one run: `SF_MODULES=id1,id2,... npm run modules:generate`.

## Commands

| Script | Role |
| --- | --- |
| `npm run modules:wizard` | Interactive pick → writes allowlist → runs sync |
| `npm run modules:sync` | Align `package.json` deps with allowlist + registryPackages → `npm install` → `modules:generate` |
| `npm run modules:generate` | Codegen only (also `predev` / `prebuild`) |

## Local vs published packages

- **Monorepo / local:** `modules:sync` prefers `file:<localPath>` (see `packages/module-*`).
- **Deploy without monorepo packages tree:** set `STARFORGE_MODULE_SOURCE=registry` and `NODE_AUTH_TOKEN` so sync installs published `@starforge/module-*` versions from GitHub Packages.

## First extracted packs

| Allowlist id | Package | Notes |
| --- | --- | --- |
| `notice-bar` | `@starforge/module-notice-bar` | Self-contained particle UI |
| `product:consent` | `@starforge/module-consent` | Banner + cookie helpers; app keeps thin `ConsentShell` host adapter |
| `product:audit` | `@starforge/module-audit` | Reader + CSV export; Core keeps `sf_admin_audit` / `recordAdminAudit`; thin host shims under `src/modules/audit` |
| `product:lexical-editor` | `@starforge/module-lexical-editor` | Optional Payload Lexical stack; TipTap stays default in core; thin host shims under `src/modules/lexical-editor`; does not delete stored Lexical JSON when off |
| `product:search` | `@starforge/module-search` | Public `/search` + `search` particle in one package; Core keeps `src/core/content/search*`; thin host shims under `src/modules/search` |
| `product:redirects` | `@starforge/module-redirects` | Admin CRUD + CSV + proxy hook; host keeps `schema.ts` for Drizzle glob and thin shims under `src/modules/redirects`; migrations stay in Core |
| `product:pwa` | `@starforge/module-pwa` | Manifest + SW register + admin knobs; host keeps `next.config.ts` / `src/sw.ts` Serwist wiring and thin shims under `src/modules/pwa`; Media stays in the core tree; migrations stay in Core |
| `product:maps` | `@starforge/module-maps` | Venue pins + live rooms + `map` / `live-map` particles in one package; host keeps `schema.ts`, `messages/*.json`, and thin shims under `src/modules/maps`; Media stays in the core tree; migrations stay in Core |
| `product:documents` | `@starforge/module-documents` | Templates, subject links, render, signing door, company contract; host keeps `schema.ts` and thin shims under `src/modules/documents`; Media and Core signature port stay in the core tree; migrations stay in Core |
| `product:profiles` | `@starforge/module-profiles` | Member persona, privacy, account doors, public `/u/[handle]`; host keeps `schema.ts`, `messages/*.json`, and thin shims under `src/modules/profiles`; Media and Forms stay in the core tree; Maps pin via `@/modules/maps/api` only; migrations stay in Core |
| `product:payments` | `@starforge/module-payments` | Cart, checkout, orders, invoices, coupons, merchants; host keeps `schema.ts`, `messages/*.json`, and thin shims under `src/modules/payments`; Email Manager stays in the core tree; gateway/fiscal adapters stay in `src/core/payments`; migrations stay in Core |
| `product:subscriptions` | `@starforge/module-subscriptions` | Plans, periods, entitlements + `subscription-plans` particle in one package; host keeps `schema.ts`, `messages/*.json`, and thin shims under `src/modules/subscriptions`; Payments / Email Manager / Forms / Profiles stay behind their public doors; migrations stay in Core |
| `product:onboarding` | `@starforge/module-onboarding` | Recruiting workflow + training + `driver-home` particle in one package; host keeps `schema.ts`, pack CSS, and thin shims under `src/modules/onboarding`; Forms / Media / Email Manager stay in the core tree; Profiles via `@starforge/module-profiles`; Documents / Fleet optional via `api.server` only; migrations stay in Core |
| `product:events` | `@starforge/module-events` | Venues, registration, ticket tiers + `event-*` particles in one package; host keeps `schema.ts`, `messages/*.json`, pack CSS, and thin shims under `src/modules/events`; Forms / Media / rich editor stay in the core tree; Payments / Profiles / Maps via their `@/modules/<id>/api` doors only; migrations stay in Core |
| `product:marketplace` | `@starforge/module-marketplace` | Classifieds listings, fees, Social feed share; host keeps `schema.ts`, `messages/*.json`, pack CSS, and thin shims under `src/modules/marketplace`; Media / Email Manager stay in the core tree; Payments / Profiles via their `@/modules/<id>/api` doors only; Social / Subscriptions optional; migrations stay in Core |
| `product:social` | `@starforge/module-social` | Member feed, friends, groups, pages, stories, albums + `social-*` particles in one package; host keeps `schema.ts`, `messages/*.json`, pack CSS, and thin shims under `src/modules/social`; Media / Forms / rich editor / Email Manager stay in the core tree; Profiles / Events / Subscriptions via their `@/modules/<id>/api` doors only; migrations stay in Core |
| `product:ads` | `@starforge/module-ads` | Ad packages, placements, and campaigns; host keeps `schema.ts` and thin shims under `src/modules/ads`; Email Manager / Forms stay in the core tree; Social / Subscriptions / Payments via their `@/modules/<id>/api` doors only; no cart/checkout/coupon tables here; migrations stay in Core |

## Requires (install + runtime)

Each pack's `requires` array in its `manifest.ts` is the only edge list. `modules:generate`, `modules:sync`, and `modules:wizard` close that graph: a chosen id pulls its dependencies into the effective allowlist. The wizard writes the closed set into `starforge.modules.json`. Site Settings → Modules turns those dependencies on when the consumer is on, and refuses to turn a dependency off while a still-enabled pack needs it.

Direct edges (transitive closure is computed, not stored):

<!-- requires-graph:start -->
- product:forms → product:media
- product:rich-editor → product:media
- product:email-manager → product:rich-editor, product:media
- product:payments → product:email-manager
- product:profiles → product:media, product:forms
- product:subscriptions → product:payments, product:email-manager, product:forms, product:profiles
- product:events → product:forms, product:media, product:rich-editor, product:payments, product:profiles, product:maps
- form → product:forms
- map → product:maps
- live-map → product:maps
- search → product:search
- event-list → product:events
- event-upcoming → product:events
- event-calendar → product:events
- event-featured → product:events
- event-mini-calendar → product:events
- event-detail → product:events
- event-countdown → product:events
<!-- requires-graph:end -->

Not edges: Events does not require Subscriptions (member price falls back). Payments does not require Forms. The marketplace stub requires nothing until that job is built. Core host (Auth, Layout, Nav, Chrome, Skin, i18n, Mailer, cache, jobs) is always present and is not a `requires` id.

## Related

- [module-toggle-architecture](./module-toggle-architecture.md)
- [replaceable-modularity-plan](./replaceable-modularity-plan.md)
- [design-module-boundary](./design-module-boundary.md)
- [`src/modules/README.md`](../../../src/modules/README.md)
