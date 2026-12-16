---
kind: plan
last_verified: 2026-12-08
---
# Settings → Modules

Spec. Work order: [modules-admin-install-build-plan](./modules-admin-install-build-plan.md). Accepted: [2026-12-07-modules-admin-install](./decisions/2026-12-07-modules-admin-install.md).

Settings → Modules is the one list of installable software. The first row is Core (`@seraxes/core`): Update when `stable` is newer, never Remove. The other rows are every installable module and particle. An app admin updates Core on its own, and installs, updates, or removes one pack on its own. There is no update-everything button. M4 replaced the toggle form with this list; M5 wires apply through `/run/starforge/host.sock`. It does not add a second hide switch.

Sources: [module-install-packages](./module-install-packages.md), [architecture-current](./architecture-current.md), `starforge.modules.json`, `scripts/sync-module-packages.mts`, `scripts/lib/install-update.mts`.

## Who

The route stays `/admin/settings`. Check now, Install, Update, and Remove require an app admin (`role=admin`, or the bootstrap admin email). Developer-admin is included. The server action checks that role again with the existing app-admin check. Anyone else who can open the page sees the list and the last check time, and does not get the buttons.

## Catalog

`module-catalog.json` at the repo root is the list git serves. One row per module and particle manifest, plus the host rows in `src/core/modules/host-manifests.ts`:

| Field | What |
| --- | --- |
| `id` | Allowlist id (`product:events`, `event-list`, `notice-bar`) |
| `kind` | `platform`, `product`, `particle`, or `atom` |
| `label` | Manifest label |
| `package` | `@seraxes/module-*` name when this id has a `registryPackages` row. Empty when the id ships inside another package or inside Core |
| `parentPackage` | The package name of the module this particle belongs to, when it has no package of its own |
| `version` | Version on this catalog |
| `requires` | Manifest `requires` |

A manifest with no `registryPackages` row is still listed. Install of that id is refused until a package row exists. Fleet, Support, Resources, and Inspection are in that state until [primeone-package-plan](./primeone-package-plan.md) lands, one pack per chat.

The locked set is `DEFAULT_PACK_MODULE_IDS` in `scripts/lib/pack-core-package.mts`. That is the default pack (Media, Forms, Pages, Email Manager, the rich editor, Consent), the platform rows, the host particles (`page-content`, `site-header`, `logo`, `menu`, `locale-switcher`, `copyright`, `spacer`, `social`, `custom`, `login`, `account-menu`), the form particle, cookie settings, and the atoms. Those rows have no Remove and no Install.

The core package ships this file. `npm run pack:core` keeps it. The file stays an array of those rows (M1). Core is not an id in that array.

The check result also stores the `@seraxes/core` version on the same `stable` commit as that file (root `package.json` `version`). The installed version is the running package’s `version`.

## Core row

| | |
| --- | --- |
| Shows | Installed `@seraxes/core` version and the `stable` version |
| Update | Yes, when `stable` is newer |
| Remove | No |
| Apply | The existing `install.sh update` plan: download that `@seraxes/core` package before stop, keep `/etc/starforge/starforge.env` and `media/`, keep `starforge.modules.json`, then `db:migrate`, build, restart. No `modules:sync` of optional packs. No seed. No second owner. No git clone and no git pull |

A pack Update does not update Core. A later gate may refuse a pack Update when the installed Core is older than the Core version on `stable`. That gate is not part of M1–M6.

## Check

A check downloads `module-catalog.json` from the `stable` branch (`https://raw.githubusercontent.com/seraxes/starforge/stable/module-catalog.json`). A private repo uses the root token file the installer already writes. The token is not copied into `starforge.env`.

The check writes one local result: the catalog, the Core version on `stable`, the time, and the error if the download failed. A failed check does not delete the previous catalog. The page reads that result and shows the time, or the error.

The same command runs once a day and when an app admin presses **Check now**. A check does not change `starforge.modules.json`, does not run `modules:sync`, and does not restart the service.

Tests inject the download. They do not call GitHub.

## The list

The page joins the last result to this instance’s allowlist and installed package versions.

| Row | Buttons |
| --- | --- |
| Core, `stable` newer than installed | **Update** |
| Core, same version | None |
| Not on the allowlist, and the id has a package or a parent package that can be synced | **Install** |
| On the allowlist, catalog version newer than the installed version | **Update** and **Remove** |
| On the allowlist, same version, and the id is not locked | **Remove** |
| Locked id | None |
| No package row yet | None. The row says it is not packaged |

One click is one row. Core is not an allowlist id. The page copies the settings shell: `admin-section`, `page-settings-panel`, `gantry-toolbar-btn`. **Check now** sits with the last-checked time. Row actions sit in the row. A new choice control must still show the saved state after submit.

## Install, Update, Remove

Install adds that id and its `requires` to `starforge.modules.json`, then runs the pack apply steps below.

Update on a pack sets that id’s package to the catalog version, then runs the same pack steps. Update is refused for an id that is not installed. Update on Core runs the Core row plan instead, and does not write the allowlist.

Remove drops that id from the allowlist. A particle that lives inside a parent package drops only that particle id. The parent package stays while any sibling id remains. When the last id that uses a package is gone, `modules:sync` removes that `@seraxes/module-*` package. Remove does not drop `sf_*` tables.

Remove is refused when:

- the id is in `DEFAULT_PACK_MODULE_IDS`
- another allowlisted id still `requires` it
- the click names more than one id

Pack apply steps, in order, after the allowlist write: `modules:sync` (the instance’s existing module source, registry on a live install and `file:` in the monorepo), `db:migrate`, `npm run build`, restart `starforge.service`. No seed. No second owner. Env and `media/` stay. The Next process does not call `systemctl`. A root helper on `/run/starforge/host.sock` accepts `modules-check`, `modules-apply` with one id, and `core-update`. The server action talks to that socket. If the socket is missing, the action stops and does not edit the allowlist. `core-update` does not edit the allowlist either.

## Not this plan

A backup screen. A git clone or a whole-tree git pull. An update-everything button. Dropping pack tables. A second Modules page. Turning the daily check into an installer. Node, Postgres, Redis, or nginx upgrades. The later gate that refuses a pack Update while Core is older than `stable`.
