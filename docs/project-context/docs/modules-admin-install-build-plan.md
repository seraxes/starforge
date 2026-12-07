---
kind: plan
last_verified: 2026-12-08
---
# Settings → Modules — build plan

Work order for [modules-admin-install-plan](./modules-admin-install-plan.md). Accepted rule: [2026-12-07-modules-admin-install](./decisions/2026-12-07-modules-admin-install.md).

One slice per chat. A slice is done when `npm run lint` and the registered `test:unit` files for that slice pass. Do not start the next slice in the same chat.

M4 replaced the toggle form on `src/app/(frontend)/admin/settings/page.tsx` with the install list. Primary nav assignment stays on that page.

## Slices

| Slice | What | Done when |
| --- | --- | --- |
| M1 | `module-catalog.json` at the repo root, written by a script from every module and particle manifest plus `src/core/modules/host-manifests.ts`. Fields: `id`, `kind`, `label`, `package`, `parentPackage`, `version`, `requires`. Ids in `DEFAULT_PACK_MODULE_IDS` are marked locked. A manifest with no `registryPackages` row is included with an empty `package`. `npm run pack:core` keeps the file. | **Done.** `npm run modules:catalog` writes the file; `scripts/module-catalog.test.ts` registered; `pack:core` ships it. |
| M2 | Check command. It downloads the `stable` `module-catalog.json` (token from the installer root token file, not from `starforge.env`) and the `@seraxes/core` version on that same commit. It writes one result: catalog, core version, time, error. A failed download keeps the previous catalog and records the error. Check now and the daily timer are the same command. The command does not change the allowlist and does not download the core package. Tests inject the download and the result path. | **Done.** `npm run modules:check`; `scripts/modules-check.test.ts` registered. Failed download keeps previous catalog; success stores time + core version; Check now argv === daily argv. |
| M3 | Row planner. Input is the last result, the installed `@seraxes/core` version, the allowlist, and installed pack versions. The Core row is `update` when `stable` is newer, and never `install` or `remove`. Each other id is `install`, `update`, `remove`, or none. Install names the id plus its `requires`. Remove of a particle drops that id and keeps the parent package while a sibling remains. Remove of the last id for a package names that package for `modules:sync` to drop. Locked ids and unpackaged ids have no action. Remove is refused while another allowlisted id `requires` it. More than one id in one click is refused. There is no action that updates Core and a pack together. | **Done.** `scripts/lib/modules-row-plan.mts`; `scripts/modules-row-plan.test.ts` registered. Core newer → Update and no Remove; same Core → none; missing → Install; older pack → Update; current optional → Remove; locked / still-required / unpackaged → none; last particle drops package; sibling keeps package. |
| M4 | Replace the Modules toggle form. The page reads the last result. The Core row is first and shows installed vs `stable`. Other rows show kind, label, installed or not, catalog version, and the M3 action. **Check now** runs the M2 command and shows the time or the error. Buttons render only for an app admin; the server action checks the role again. Submit does not sync, download Core, or restart yet. Chrome matches Settings (`admin-section`, `page-settings-panel`, `gantry-toolbar-btn`). Controls still show the new state after submit. | **Done.** Toggle form replaced; `modules-manager.test.tsx` registered; Check now / row actions gate on `userIsAppAdmin`; apply deferred to M5. |
| M5 | Apply. Pack: `install.sh modules apply <install\|update\|remove> <id>` plans allowlist write, `modules:sync`, `db:migrate`, build, and restart, with injected runners, one id only. Core: `core-update` uses the `install.sh update` plan (download `@seraxes/core` at the `stable` version before stop, keep env, `media/`, and `starforge.modules.json`). Core update does not call `modules:sync`. The Next action does not call `systemctl`. It sends `modules-apply` or `core-update` to `/run/starforge/host.sock`. A missing socket does not edit the allowlist. No seed, no second owner, no `sf_*` drop. Wire the M4 buttons to these commands. | **Done.** `scripts/modules-apply.test.ts` registered; Install / Update / Remove / Core Update send to host.sock; pack steps sync → migrate → build → restart; Core update skips `modules:sync`. |
| M6 | Daily timer. A systemd timer runs the M2 command once a day. Plan the unit the way the installer plans units. The timer and **Check now** share that command. | **Done.** `scripts/lib/modules-check-timer.mts`; `scripts/modules-check-timer.test.ts` registered. Timer argv === Check now; unit text does not run `modules:sync`. |

## Not in these slices

A backup screen. A git clone or a whole-tree git pull. An update-everything button. Dropping pack tables. A second Modules page. Installing Node, Postgres, Redis, or nginx. The later gate that refuses a pack Update while Core is older than `stable`.
