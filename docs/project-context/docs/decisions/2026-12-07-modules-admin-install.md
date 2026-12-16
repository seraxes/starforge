---
kind: decision
last_verified: 2026-12-07
---

# Settings → Modules installs, updates, and removes packs

**Date:** 2026-12-07

**Decision:** Settings → Modules is where an app admin manages installable software. The first row is Core (`@seraxes/core`): Update when `stable` is newer, never Remove. The other rows are modules and particles from the last git `stable` check. That check runs daily and when an app admin presses Check now. An app admin may Install, Update, or Remove one optional row. Remove drops that id from the allowlist and removes its package from the instance when no remaining allowlisted id still uses that package. Core and each pack update on their own. There is no update-everything button.

**Status:** accepted

**Supersedes:** The “runtime toggle does not uninstall” row in [module-install-packages](../module-install-packages.md). The one-save mass-off guard in [2026-11-27-modules-toggle-mass-off](./2026-11-27-modules-toggle-mass-off.md) stays until this page replaces the toggle form.

**Constraint (one sentence an agent can follow):** Settings → Modules must show a Core row (`@seraxes/core`, Update only, through the `install.sh update` plan, never Remove) plus the last git `stable` check of modules and particles, refresh that check on a daily timer and on Check now without installing, and, for an app admin, Install, Update, or Remove exactly one optional module or particle; Remove must take that pack off disk via `modules:sync` when nothing left requires it, and must refuse the default pack, a core particle, Core itself, and any id another installed pack still requires.

**Consequences:**

- The catalog is the `stable` branch on GitHub (`module-catalog.json`: id, kind, label, package or parent package, version, `requires`). A check downloads it and writes a local result (catalog, Core version on `stable`, time, error). The page reads that result and shows when it last ran. The same check runs once a day and when an app admin presses Check now. A check does not install, update, or remove anything. An unlocked row whose stable check still has an empty package and empty parent package takes `package`, `parentPackage`, and a missing `core` floor from the `module-catalog.json` shipped in the install tree. The row list, version, and locked flag stay the stable check. That fill is applied again when `modules apply` plans the click, and it is not written back into the result file.
- The Core row compares the installed `@seraxes/core` version with the version on `stable`. That version changes only when a person bumps `package.json` ([2026-12-08-core-version-bump-is-manual](./2026-12-08-core-version-bump-is-manual.md)). Update downloads that core package the way `install.sh update` does: download before stop, keep env and `media/`, then migrate, build, and restart. It does not `modules:sync` optional packs and it does not replace `starforge.modules.json`. Unpack restores that allowlist, skips `media/`, replaces `src`, `scripts`, `packages`, and `public`, and core-update reinstalls the preserved registry versions after `npm ci` without taking newer catalog versions. There is no Remove on that row. A pack Update stays a separate click. Whether that Update is legal depends on the pack version’s Core floor, not on the installed Core equaling `stable` ([2026-12-09-pack-core-version-floor](./2026-12-09-pack-core-version-floor.md)).
- One click does one id. Install also adds that id’s `requires`. A particle that lives inside a parent package is listed on its own; Remove drops that particle’s id, and the parent package stays while any sibling id remains.
- Remove does not drop `sf_*` tables. Reinstall keeps the data.
- The default pack has no Remove: Media, Forms, Pages, Email Manager, the rich editor, Consent. Core particles (`page-content`, `site-header`, `logo`, `menu`, and the other host particles) have no Remove.
- After Install, Update, or Remove of an optional row the host runs `modules:sync`, `db:migrate`, build, and restarts the service. Core Update uses the update plan above instead of `modules:sync`. The screen in tree today still only toggles installed packs; that screen is replaced by this one, not extended with a second hide switch. No git clone and no whole-tree git pull.
- App admin (`role=admin`, including developer-admin) may use the three actions. The server action checks that role again.

**Verification:** M1–M5 are in tree (`module-catalog.json`; check command; row planner; Settings → Modules list; apply via host.sock). Work order: [modules-admin-install-build-plan](../modules-admin-install-build-plan.md). M3 covers the Core row (Update when `stable` is newer, never Remove), missing id → Install, older version → Update, current optional id → Remove, default pack and a still-required id → no Remove, last particle of a package → package removed, sibling particle remains → package kept. M4 replaced the toggle form. M5 wires Install / Update / Remove / Core Update through `/run/starforge/host.sock` (`modules apply` / `core-update`); Core Update keeps env and `media/`, skips `modules:sync`. M6 is the daily timer.

**Files to update:**

- Rule: none (install door, not a new pack boundary)
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: `src/core/modules/README.md`
- Reference: `docs/project-context/docs/module-install-packages.md`
