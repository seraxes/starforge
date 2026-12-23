---
kind: decision
last_verified: 2026-12-22
---

# Env file keeps a backup copy

**Date:** 2026-12-22

**Decision:** The live env file keeps `.bak` and `.bak.prev` beside it. On service start, update, and pack apply, a missing file or a file overwritten with placeholder secrets is restored from the newest usable copy. A usable live file is never replaced by a backup. Install and the Environment write refresh the copy. Backup files are mode `600`. The live path is `<install>/.env` ([2026-12-23-live-env-in-install-dir](./2026-12-23-live-env-in-install-dir.md)).

**Status:** accepted

**Supersedes:** none. Live path moved by [2026-12-23-live-env-in-install-dir](./2026-12-23-live-env-in-install-dir.md).

**Constraint (one sentence an agent can follow):** Never leave the live env file without a usable `.bak` copy, and restore that copy when the live file is missing or replaced with placeholder secrets.

**Consequences:**

- `starforge.service` runs `scripts/env-file-guard.mts` as root before Node starts.
- Update and pack apply restore the env file from backup before they refuse a missing file.
- Chrome → Environment copies `.env.local` to `.env.local.bak` before a rewrite and restores that copy if the overlay is gone.
- Operators still edit the live file over SSH. A usable hand edit becomes the new backup on the next guard run.

**Verification:** `scripts/env-file-guard.test.ts` restores a deleted file and a placeholder overwrite, and refuses when both the file and the backups are missing. `scripts/install-service.test.ts` requires the app unit `ExecStartPre` guard.

**Files to update:**

- Rule: none
- Live map: Linux server installer row
- Owner README: `docs/ops/linux-install-plan.md`, `docs/ops/backup-restore.md`, `docs/ops/starforge-hu.md`, `INSTALL.md`
