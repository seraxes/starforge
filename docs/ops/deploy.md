---
kind: reference
last_verified: 2026-12-12
---
# Deploy

Sources: `package.json` scripts, `.github/workflows/ci.yml`, `src/app/api/health/route.ts`.

Node engines from `package.json`: `^22.23.4 || >=24.22.1`. CI uses Node 22.

## Dev / staging workflow

**Local → publish → verify on the server.** That is the normal loop.

1. Develop and check locally (`npm run dev`, lint, area unit tests, e2e when useful).
2. Push / publish the version the install consumes (manual Core bump → CI → `stable` when Core is in play).
3. On staging or live, run the real update path (`install.sh update`, Settings → Modules / host helper) and confirm health.

The server is not a git checkout and not a remote IDE. Do not SSH-edit app source or rsync a local tree over the install as a development shortcut — that skips the update engine, ownership (`starforge`), and restart path you need to trust.

| Kind of change | Trust locally first | Must also prove on staging |
| --- | --- | --- |
| App / pack logic and most admin UI | Yes | Optional smoke |
| Installer, core-update, modules apply, host.sock, tree ownership, migrate/build/restart | Partial only | Yes — after a real publish/update |

Standing preference: [preferences](../project-context/preferences.md) (Dev / staging workflow). Live site notes: [starforge.hu](./starforge-hu.md).

## Commands the repo defines

| Step | Command | Notes |
| --- | --- | --- |
| Install dependencies | `npm ci` | Used by CI. Not a `package.json` `scripts` entry — npm built-in. |
| Apply DB migrations | `npm run db:migrate` | Runs `tsx scripts/db-migrate.mts` (Core Drizzle migrate, then drops a leftover `payload` schema if one is still present). |
| Build | `npm run build` | `prebuild` runs `npm run modules:generate`. |
| Start | `npm run start` | `next start` via the package script. |
| Seed (optional / CI smoke) | `npm run seed` | Refused when `NODE_ENV=production` unless `STARFORGE_ALLOW_PRODUCTION_SEED=1` — see [production-env-checklist](./production-env-checklist.md). |

Related scripts that exist but are not the primary deploy path: `db:core:migrate` (drizzle-kit only), `db:core:generate`, `db:core:push`, `modules:generate`, `modules:sync`.

## Health check

`GET /api/health` (`src/app/api/health/route.ts`).

- Success `200`: `{ "ok": true, "service": "starforge-core", "database": "up", "timestamp": "…" }`
- Failure `503`: `{ "ok": false, "service": "starforge-core", "database": "down", "error": "…", "timestamp": "…" }`

CI smoke starts the server with `npm run start`, then curls `http://127.0.0.1:3000/api/health` and requires `"ok":true`. After curl checks pass, the same job runs Playwright page smoke (`npm run test:e2e`) against Chromium (home, login, admin gate, authenticated Dashboard, social feed) and fails on page/console errors. Locally: start the app (seeded for auth routes), then `npm run test:e2e` or `npm run test:e2e:ui`.

## Host / process manager

How to run it: [INSTALL.md](../../INSTALL.md). Spec: [linux-install-plan](./linux-install-plan.md). Work order: [linux-install-build-plan](./linux-install-build-plan.md). Optional modules P1–P16 and core package C1 (`npm run pack:core` → `@seraxes/core`) are in tree; installer I1–I5 are done (`install.sh` and `install.sh update`). The server does not clone the git repository. Docker as a full installer stays later. The live site is [starforge.hu](./starforge-hu.md).

## Rollback

TODO(owner): rollback procedure. There is no `rollback` (or equivalent) script in `package.json`. Do not invent a rollback command.
