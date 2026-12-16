---
kind: plan
last_verified: 2026-12-16
---

# PrimeOne package shells

Live map wins: [architecture-current](./architecture-current.md). This file does not change product slices. It only moves Fleet, Support, Resources, and Inspection out of the host tree into `@seraxes/module-*` packages so Settings → Modules can Install them. One slice per chat.

Product behavior stays. Later slices stay closed: Fleet 4–7 (routes, attendance), Support S7 (import), Resources R4 (counted stock), Inspection I5 (template seed, Fleet vehicle section). Packs stay `defaultEnabled: false`. Do not add them to `DEFAULT_PACK_MODULE_IDS`. Do not enable them on Airsoft Nexus.

They are already on the monorepo preset `presets.core` in [starforge.modules.json](../../../starforge.modules.json). They have no `registryPackages` row, so the catalog `package` field is empty and Install is refused. The published core tarball already omits their `src/modules/<id>` trees (`UNPUBLISHED_HOST_FOLDERS` in `scripts/lib/pack-core-package.mts`).

## Stop

A slice is the move plus the wiring list below. Nothing else.

- Do not run `npm run modules:catalog`, `npm run modules:sync`, or `npm run modules:generate`.
- Do not edit `src/generated/**`. Import paths stay `@/modules/<id>/…`, so the registry does not need a rebuild.
- Do not bump Core or the pack version. Do not commit. Do not push.
- Do not edit the live map, this plan, or another pack’s files.
- Do not move `schema.ts` or a CSS file named by `manifest.styles`. Drizzle only globs `src/modules/*/schema.ts`.
- Do not change a caller. If something outside the pack imports `@/modules/<id>/…`, leave that import and put a shim at that same path.
- `scripts/module-catalog.test.ts` already fails the full-file deep-equal because other rows carry `core` and `buildModuleCatalogRows` does not emit it. Do not fix that failure. Do not change the builder. Do not delete floors. Patch only this pack’s catalog row by hand. P1 also updates the single assertion that `product:fleet` has an empty `package`.
- If a check fails for a reason outside this move, stop and report it.

## Pattern

Match the shim shape in `src/modules/onboarding/api.ts` only. Do not copy other Onboarding files.

| Stays under `src/modules/<id>/` | Moves to `packages/module-<id>/src/` |
| --- | --- |
| `manifest.ts` (still imported from `src/modules/manifest-index.ts`) | Stores, rules, doors, actions, admin bodies, public views |
| `schema.ts` (Drizzle glob is `src/modules/*/schema.ts` only) | Tests that import those files |
| Pack CSS named by `manifest.styles` | |
| `README.md` | |
| One-line shims for `api.ts`, `api.server.ts`, and every `pageImportPath` / public route the manifest names | |

A shim is a re-export, the same shape as `src/modules/onboarding/api.ts`:

```ts
export { FLEET_MODULE_ID, runFleetDoor } from '@seraxes/module-fleet/api'
```

Callers keep `@/modules/<id>/api` and `api.server`. No pack imports another pack’s store or `schema.ts`. Fleet, Documents, and Onboarding stay `loadModuleDoor` calls.

`package.json` exports must name every path a shim imports. Peer deps match `@seraxes/module-onboarding`. `publishConfig.registry` is `https://npm.pkg.github.com`.

## Wiring every slice repeats

- `starforge.modules.json` `registryPackages`: `name`, `version` (the manifest version, unchanged), `localPath`.
- Root `package.json` dependency `file:packages/module-<id>`. Edit that one line. Do not run `modules:sync`.
- `tsconfig.json` paths `@seraxes/module-<id>` and `@seraxes/module-<id>/*`.
- `next.config.ts` `transpilePackages`.
- `module-catalog.json`: one row only. Set `package` to the npm name and `core` to `^` plus the `version` in root `package.json` (`^0.1.62` on 2026-12-16). Keep `locked: false` and the manifest version. Do not rewrite the file.
- Remove that id from `UNPUBLISHED_HOST_FOLDERS` and `UNPUBLISHED_ALLOWLIST_IDS`. The folder id is already in `OMITTED_MODULE_FOLDER_IDS`. Add `@seraxes/module-<id>` to `OMITTED_NPM_PACKAGE_NAMES`.
- Move `test:unit` paths from `src/modules/<id>/` to `packages/module-<id>/src/` for files that moved.
- `npm run check:atomic` when the public door or manifest moved. `npm run lint` and the pack’s unit tests.

Only locked default-pack rows nest under the Core disclosure (`isModulesCoreBundledRow`). An optional pack with a package name is its own Install / Update / Remove row.

## Slices

```mermaid
flowchart LR
  P1[P1 Fleet]
  P2[P2 Support]
  P3[P3 Resources]
  P4[P4 Inspection]
  P1 --> P2
  P1 --> P3
  P4
```

P4 does not wait on P1. P2 and P3 wait on P1 so their Fleet door still resolves through the Fleet package.

Paste (replace N):

```
Build only slice N of docs/project-context/docs/primeone-package-plan.md.
Read the Stop section and follow it.
Do not start the next slice. Do not enable the pack. Do not add it to DEFAULT_PACK_MODULE_IDS.
Do not change door exports, tables, admin routes, callers, schema.ts, or pack CSS.
Do not run modules:catalog, modules:sync, or modules:generate.
Do not edit src/generated, the catalog builder, the live map, or any other pack.
Do not bump versions. Do not commit.
scripts/module-catalog.test.ts full-file deep-equal already fails on existing core floors. Do not fix that.
Run npm run lint, this pack's unit tests, and npm run check:atomic.
If a failure is outside this move, stop and report it. Do not weaken a check.
```

### P1 — Fleet

Package `@seraxes/module-fleet` at the manifest version `0.3.0`.

Host shims: `api.ts`, `api.server.ts`, and the admin pages named in `src/modules/fleet/manifest.ts` (`FleetStationsPage`, `FleetVehiclesPage`, `FleetShiftsPage`, `FleetLeavePage`, `FleetHolidaysPage`, `FleetRentalsPage`, `FleetHomeRunPage`).

Door stays `fleet-api` on `@/modules/fleet/api.server`: `bookShift`, `approveShift`, `cancelShift`, `reassignShift`, `getShift`, `listCarsForPerson`, `listStations`, `loadFleetSettings`, `getHomeSummary`. Onboarding stays `loadModuleDoor('onboarding-api-server')`.

Update `scripts/module-catalog.test.ts` so `product:fleet` expects `@seraxes/module-fleet` instead of an empty `package`.

### P2 — Support

Package `@seraxes/module-support` at `0.6.0`. After P1.

Host shims: `api.ts`, `api.server.ts`, `SupportInboxPage`, `SupportDelayDeskPage`, `SupportKindsPage`, `SupportTicketPage`, `AccountRequestsPage`. Keep `support.css` in `src/modules/support` (`manifest.styles`).

Fleet stays `loadModuleDoor('fleet-api')` for `getShift`, `cancelShift`, `reassignShift`. No Fleet store import. Forms and Email Manager stay their public doors. No `getMailer()`.

### P3 — Resources

Package `@seraxes/module-resources` at `0.3.0`. After P1.

Host shims: `api.ts`, `api.server.ts`, `ResourcesTypesPage`, `ResourcesItemsPage`, `ResourcesDepotsPage`, `AccountItemsPage`. Keep `resources.css` in `src/modules/resources`.

Fleet stays `loadModuleDoor('fleet-api')` `listStations`. Documents stays `loadModuleDoor('documents-api-server')` `renderDocumentTemplate`. Documents off still issues. No Documents store import.

### P4 — Inspection

Package `@seraxes/module-inspection` at `0.1.0`. Any time.

Host shims: `api.ts`, `api.server.ts`, `InspectionAdminPage`.

Door stays `inspection-api`: `listRunsForSubject`, `getHomeSummary`. No new `optionalRequires`. No Fleet, Forms, or Support import.
