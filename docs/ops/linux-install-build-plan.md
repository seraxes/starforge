---
kind: plan
last_verified: 2026-12-05
---
# Linux installer — build plan

Work order for [linux-install-plan](./linux-install-plan.md). One slice per chat. A slice is done when `npm run lint` and the area's registered `test:unit` files pass, plus `npm run check:atomic` when a manifest, schema, or public door changes, and `npm run check:docs` when a live doc changes.

Do not write `install.sh` before the package slices and the core package are done. Do not clone the git repository onto the server in any slice.

## What this builds

1. Each optional module becomes a published `@starforge/module-*` package. Particles of that module go inside it.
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
- Do not add `@starforge/core-sdk`. Do not add a row to `scripts/module-boundary-allowlist.json`.

Migrations stay in `src/core/db/migrations` for these slices. A pack does not get its own migration runner here.

## Package slices

Default-pack code stays in the core package: Media, Forms, Pages, Email Manager, the rich editor, and Consent. Consent is already `@starforge/module-consent` and is bundled with `file:packages/module-consent`. It is not published as a download of its own.

| Slice | Module | After |
| --- | --- | --- |
| P1 | Audit | — |
| P2 | Lexical editor | — |
| P3 | Search | — |
| P4 | Redirects | — |
| P5 | PWA | Media, already in the default pack |
| P6 | Maps | Media |
| P7 | Documents | Media |
| P8 | Profiles | Media, Forms |
| P9 | Payments | Email Manager |
| P10 | Subscriptions | Payments, Profiles |
| P11 | Onboarding | Profiles. Fleet stays an optional edge, not a blocker |
| P12 | Events, including its particles | Payments, Profiles, Maps |
| P13 | Marketplace | Payments, Profiles |
| P14 | Social, including its particles | Profiles |
| P15 | Ads | Social, Subscriptions, Payments |
| P16 | Notice bar | Already extracted. Publish the existing package. Do not move it again |

P1 is the pilot. Later slices copy it. One module per chat.

## Core package

| Slice | Done when |
| --- | --- |
| C1 | CI builds a core package that contains the default pack and Consent, and does not contain the optional modules from P1–P16. A clean unpack has no `src/modules/social`, `src/modules/events`, or the other optional trees. The package is versioned and published. Downloading it does not use `git clone`. |

C1 starts after P16.

## Installer

Logic lives in `scripts/*.mts` with a thin `install.sh`. Tests cover success and failure. Bash is not the place for the rules.

| Slice | Done when |
| --- | --- |
| I1 | Preflight. Node `^22.23.4` or `>=24.22.1` passes, including newer releases in that range. Node 23 fails. Postgres 16+, Redis 7+, nginx 1.18+, and 8 GB free RAM are checked. Every failed row is reported, then the script stops. Git is not required. |
| I2 | Download and unpack the core package into the current directory. `npm ci` runs as `starforge`, not root. The env file is written once, mode `640`, and a second run does not replace the three secrets. The GitHub token and the owner password are not process arguments and are not keys in `starforge.env`. |
| I3 | The wizard cannot turn off the default pack. Optional modules install from the registry. `db:migrate` does not create a `payload` schema. Build and migrate both see the env file. The owner account is created through signup with `STARFORGE_SEEDING=1`. `npm run seed` is not run. |
| I4 | systemd unit uses the absolute Node path. nginx proxies to `127.0.0.1:3000` with `client_max_body_size 12m` and `X-Real-IP`. Certificate files are checked before an HTTPS site is written. Local `/api/health` is checked before the public `https://` URL. A missing certificate stops the run unfinished. |
| I5 | `install.sh update` downloads the new core package before stopping the service. A failed download leaves the site up. Env and `media/` are unchanged. |

I1 starts after C1.

## Not in these slices

Docker as the installer. Caddy. Postgres on another server. Apache. SMTP, S3, and email verification. A second Node process. Owner delete-protection and the recovery-secret login. A per-package migration runner. `git clone` of this repository.
