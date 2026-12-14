---
kind: decision
last_verified: 2026-12-09
---

# Install tree is starforge-owned

**Date:** 2026-12-09

**Decision:** After unpack, first install, `install.sh update`, and Settings → Modules core-update / modules apply, the install directory (and the staging `.release` tree while building) is owned by the service user `starforge` via `chown -R starforge:starforge`. Writable dirs (`media/`, `data/`, `node_modules/`, `.next/`, `.starforge/`, `.npm/`) are created as that user. The app tree is not split so that `src/`, `scripts/`, `packages/`, or `public/` stay root-owned. `data/` (content-locale JSON) must also be in the app unit `ReadWritePaths` under `ProtectSystem=strict`.

**Status:** accepted

**Supersedes:** The interim layout that kept `install.sh` / `scripts/` / `src/` / `packages/` / `public/` root-owned while only writable dirs were `starforge` (that layout caused Core Update `modules:generate` EACCES). Restores the intent of `30c50b20` and the Linux install plan (“owned by the service user after install”).

**Constraint (one sentence an agent can follow):** Never leave the install or release tree root-owned under `src/`, `scripts/`, `packages/`, or `public/`; always apply recursive `starforge` ownership after unpack before npm/build as `starforge`, and do not remove or weaken `sf-install-tree-ownership`.

**Consequences:**

- `serviceUserTreePlans` is one recursive chown of the install/release dir plus `install -d` for writable dirs.
- npm ci / build / migrate continue to run as `starforge`.
- `starforge-host.service` may still run as root; it does not need the app tree to be root-owned.
- Agents must not reintroduce root-owned source trees to “protect” installer scripts.

**Verification:** `scripts/install-core.test.ts` asserts `serviceUserTreePlans` recursively chowns the install root to `starforge` and does not chown any path to `root`. Live: `stat` under `/var/www/starforge` shows `starforge:starforge` after update.

**Files to update:**

- Rule: `.cursor/rules/sf-install-tree-ownership.mdc` (alwaysApply)
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/core/modules/README.md`
- Reference: `docs/ops/starforge-hu.md`, `docs/ops/linux-install-plan.md`
