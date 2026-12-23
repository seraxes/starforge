---
kind: decision
last_verified: 2026-12-23
---

# Live env file lives in the Starforge directory

**Date:** 2026-12-23

**Decision:** The live env file is `<install>/.env` (for starforge.hu, `/var/www/starforge/.env`). `starforge.service` loads that file. Chrome → Environment writes the same file after the developer-admin password unlock. `/etc/starforge/starforge.env` is a one-time migrate source when `<install>/.env` is missing. `/etc/starforge/npm-token` stays root-only in `/etc`. Update and unpack leave `<install>/.env` in place. The file is mode `600` and owned by `starforge` so the service user can write it. Backups are `.env.bak` and `.env.bak.prev` beside it.

**Status:** accepted

**Supersedes:** the live-path half of [2026-12-22-env-file-backup](./2026-12-22-env-file-backup.md). Backup and restore rules stay. The path moves.

**Constraint (one sentence an agent can follow):** Load and edit live secrets from `<install>/.env`, and copy `/etc/starforge/starforge.env` there only when the install-dir file is missing.

**Consequences:**

- Install writes `<install>/.env` once. A second run leaves secrets alone.
- Update copies a missing `<install>/.env` from `/etc/starforge/starforge.env`, then rewrites `starforge.service` so `EnvironmentFile` is the install-dir file.
- The app unit may write `.env`, `.env.bak`, and `.env.bak.prev`. Those files exist before start so `ProtectSystem=strict` does not ignore a missing path.
- Local `npm run dev` still uses `.env` plus the `.env.local` overlay. Production Chrome → Environment writes `<install>/.env`.
- Unset `STARFORGE_ENV_EDITOR` allows Environment writes after unlock. `off` or `readonly` still forces read-only.

**Verification:** `scripts/install-core.test.ts` resolves the default env path under the install dir. `scripts/env-file-guard.test.ts` copies a missing install-dir file from the legacy `/etc` path. `scripts/install-service.test.ts` requires `EnvironmentFile=<install>/.env` and ReadWritePaths for that file. `scripts/install-update.test.ts` keeps an explicit `--env-file` parse.

**Files to update:**

- Rule: none
- Live map: Linux server installer row
- Owner README: `docs/ops/linux-install-plan.md`, `docs/ops/backup-restore.md`, `docs/ops/starforge-hu.md`, `INSTALL.md`
