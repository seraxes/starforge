---
kind: plan
last_verified: 2026-12-06
---
# Linux installer — build plan

Work order for [linux-install-plan](./linux-install-plan.md). One slice per chat. A slice is done when `npm run lint` and the area's registered `test:unit` files pass, plus `npm run check:atomic` when a manifest, schema, or public door changes, and `npm run check:docs` when a live doc changes.

Do not write `install.sh` before the package slices and the core package are done. Do not clone the git repository onto the server in any slice.

## What this builds

1. Each optional module becomes a published `@seraxes/module-*` package. Particles of that module go inside it.
2. CI publishes a core package: the default pack only, with Consent inside it. No optional-module source.
3. `install.sh` downloads that core package, then the optional packages the operator chose.

Owner delete-protection and the recovery-secret login stay out. The installer creates the first user and records the email. The role table in the spec is the target, not this build.

## Package shape

Every package slice does the same thing:

- Move the implementation to `packages/module-<id>`.
- Leave a thin manifest in `src/modules/<id>`. `src/modules/manifest-index.ts` imports that manifest and does not import the implementation.
- The package may import `@/core` and `@/core/<port>`. Another pack is reached only through `@/modules/<id>/api` or `api.server`.
- Add a `registryPackages` row. `npm run modules:sync` with `STARFORGE_MODULE_SOURCE=registry` installs it only when the id is allowlisted.
- Publish to `https://npm.pkg.github.com`.
- Do not add `@seraxes/core-sdk`. Do not add a row to `scripts/module-boundary-allowlist.json`.

Migrations stay in `src/core/db/migrations` for these slices. A pack does not get its own migration runner here.

## Package slices

Default-pack code stays in the core package: Media, Forms, Pages, Email Manager, the rich editor, and Consent. Consent is already `@seraxes/module-consent` and is bundled with `file:packages/module-consent`. It is not published as a download of its own.

| Slice | Module | After |
| --- | --- | --- |
| P1 | Audit | Done — `@seraxes/module-audit` |
| P2 | Lexical editor | Done — `@seraxes/module-lexical-editor` |
| P3 | Search | Done — `@seraxes/module-search` |
| P4 | Redirects | Done — `@seraxes/module-redirects` |
| P5 | PWA | Done — `@seraxes/module-pwa` (Media stays in the core tree) |
| P6 | Maps | Done — `@seraxes/module-maps` (Media stays in the core tree) |
| P7 | Documents | Done — `@seraxes/module-documents` (Media stays in the core tree) |
| P8 | Profiles | Done — `@seraxes/module-profiles` (Media and Forms stay in the core tree) |
| P9 | Payments | Done — `@seraxes/module-payments` (Email Manager stays in the core tree) |
| P10 | Subscriptions | Done — `@seraxes/module-subscriptions` (Payments, Profiles) |
| P11 | Onboarding | Done — `@seraxes/module-onboarding` (Profiles; Fleet optional edge) |
| P12 | Events, including its particles | Done — `@seraxes/module-events` (Payments, Profiles, Maps) |
| P13 | Marketplace | Done — `@seraxes/module-marketplace` (Payments, Profiles) |
| P14 | Social, including its particles | Done — `@seraxes/module-social` |
| P15 | Ads | Done — `@seraxes/module-ads` (Social, Subscriptions, Payments) |
| P16 | Notice bar | Done — `@seraxes/module-notice-bar` (already extracted; local `file:` package; GitHub Packages publish waits on `NODE_AUTH_TOKEN`) |

P1 is the pilot. Later slices copy it. One module per chat.

## Core package

| Slice | Done when |
| --- | --- |
| C1 | Done — `npm run pack:core` builds `@seraxes/core` (default pack + Consent as `file:packages/module-consent`). Optional P1–P16 trees and unpackaged PrimeOne packs are omitted from the artifact. CI uploads the versioned tarball; publish to `https://npm.pkg.github.com` runs only when `NODE_AUTH_TOKEN` is set. A clean unpack builds without `git clone`. Local monorepo still uses `file:` packages and is not switched to `STARFORGE_MODULE_SOURCE=registry`. |

C1 starts after P16.

## Installer

Logic lives in `scripts/*.mts` with a thin `install.sh`. Tests cover success and failure. Bash is not the place for the rules.

| Slice | Done when |
| --- | --- |
| I1 | Done — Preflight. Node `^22.23.4` or `>=24.22.1` passes, including newer releases in that range. Node 23 fails. Postgres 16+, Redis 7+, nginx 1.18+, and 2 GB free RAM are checked. Every failed row is reported, then the script stops. Git is not required. Rules live in `scripts/lib/install-preflight.mts`; `install.sh` only calls `scripts/install-preflight.mts`. |
| I2 | Done — Download/unpack `@seraxes/core` into the current directory (no `git clone`; Consent stays inside the package). `npm ci` runs as `starforge` and refuses root. `/etc/starforge/starforge.env` is written once, mode `640`; a second run leaves the three secrets unchanged. `NODE_AUTH_TOKEN` lives in a root-only npm auth file; token and owner password are not process arguments and are not keys in `starforge.env`. Rules in `scripts/lib/install-core.mts`; `install.sh` calls preflight then `scripts/install-core.mts`. |
| I3 | Done — Wizard cannot turn off the default pack (Core, Media, Forms, Pages, Email Manager, rich editor, Consent). Optional modules install from GitHub Packages with `STARFORGE_MODULE_SOURCE=registry`; an off module is not downloaded; Consent stays `file:` inside the core package. Env file is exported for `db:migrate` and `build` (`NEXT_PUBLIC_APP_URL` at build). Migrate does not create a `payload` schema (drops a leftover if present). After migrate, `npm run starter` writes the default logo, one welcome page, and the Main menu when the site is empty. Owner via Better Auth `signUpEmail` with `STARFORGE_SEEDING=1` for that process only; no `npm run seed`, no `STARFORGE_ALLOW_PRODUCTION_SEED`. The starter is not the demo seed. Second run skips a second owner and does not replace the three secrets. Rules in `scripts/lib/install-configure.mts`; `install.sh` calls preflight → core → `scripts/install-configure.mts`. |
| I4 | Done — systemd unit uses the absolute Node path (not `npm run start`). nginx proxies to `127.0.0.1:3000` with `client_max_body_size 12m` and `Host` / `X-Real-IP` / `X-Forwarded-*`. Certificate paths are read from the hostname’s existing nginx server block; if none matches or the files are not on disk, the install stays unfinished and says the domain is not set up. Local `/api/health` is checked before the public `https://` URL; finished only when both return `"ok":true`. Second run does not replace the three secrets. Rules in `scripts/lib/install-service.mts`; `install.sh` calls preflight → core → configure → `scripts/install-service.mts`. |
| I5 | Done — `install.sh update` downloads the new `@seraxes/core` package before stopping the service. A failed download leaves the site up. After a successful download: stop, unpack, `npm ci` as `starforge`, `modules:sync`, `db:migrate`, `npm run build`, start. Env and `media/` are unchanged; the three secrets stay the same; no git; no seed; no base starter (an update must not rewrite an edited welcome page); no second owner; no rollback command. Rules in `scripts/lib/install-update.mts`; `install.sh update` only calls `scripts/install-update.mts`. |

I1 starts after C1.

## Not in these slices

Docker as the installer. Caddy. Postgres on another server. Apache. SMTP, S3, and email verification. A second Node process. Owner delete-protection and the recovery-secret login. A per-package migration runner. `git clone` of this repository.
