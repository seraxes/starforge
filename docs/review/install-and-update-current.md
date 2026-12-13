# Install and update today, and the smooth-install plan

One review file. Part 1 is how install and update behave in the scripts on 2026-12-12. Part 2 is the Smooth module install plan after review. The plan is not built.

This is not a decision and it does not replace [architecture-current](../project-context/docs/architecture-current.md). Where an older ops paragraph disagrees with the scripts, Part 1 follows the scripts. The paragraph that is behind is called out at the end of Part 1.

# Part 1 — How install and update work today

## Two processes, one public port

nginx proxies the site to `127.0.0.1:3000`. There is one upstream.

`starforge.service` is the app. It runs as the `starforge` user, `WorkingDirectory` is the install directory, `EnvironmentFile` is `/etc/starforge/starforge.env`, and `ExecStart` is the absolute Node binary plus `next start` on `127.0.0.1:3000`. It is `Type=simple` and `Restart=on-failure`. The unit may write `media/`, `.starforge/`, `.next/`, and `node_modules/`. It does not call `systemctl`.

`starforge-host.service` is a root helper. It listens on `/run/starforge/host.sock` and is not restarted when the app restarts. Settings → Modules talks only to that socket. The helper answers `{ ok: true, accepted: true }`, closes the client, then starts `install.sh`. One child at a time. A second click while a child is running is refused with “another update is running”. Child output goes to `/var/log/starforge/host.log`. The page follows `.starforge/modules-progress.json`, which the exchange step leaves in place.

`install.sh update`, `install.sh core-update`, and `install.sh modules apply` also take `.starforge/update.lock` (`flock` on Linux).

Pack code is compiled into the Next build. `src/generated/module-registry.server.ts` is imported when the process boots, and modules register once per process. A new pack is visible after a new build is the one `next start` is serving. An allowlisted pack is on for admin nav and public doors after that boot, unless site settings store an explicit off toggle ([2026-12-12-modules-install-enables](../project-context/docs/decisions/2026-12-12-modules-install-enables.md)).

`npm run build` sets a 2048 MB heap. Preflight refuses a machine with less than 2 GB free.

## First install

There is no app process yet. Building in the install directory does not take an existing site down. `sudo bash bootstrap.sh` downloads `@seraxes/core` into an empty directory and runs `install.sh`. `sudo bash bootstrap.sh --browser` serves the same questions on `127.0.0.1:3000` (nginx is already aimed at that port), then drops that listener so `starforge.service` can bind the port.

`install.sh` with no arguments runs four scripts, in order:

1. `scripts/install-preflight.mts` — Node `^22.23.4` or `>=24.22.1`, Postgres 16+, Redis 7+, nginx 1.18+, 2 GB free RAM. Every failed row is reported, then the script stops. It does not install those packages.
2. `scripts/install-core.mts` — resolve `@seraxes/core` from `stable`’s `package.json` (not the npm `latest` tag), download the tarball, require the unpacked version to match, unpack into the install directory. Consent is inside that package. No git clone. Then `npm ci` as `starforge`. Write `/etc/starforge/starforge.env` once (mode 640). A second run leaves the three secrets alone. The GitHub token stays in `/etc/starforge/npm-token` (mode 600). It is not an env key and not a command argument.
3. `scripts/install-configure.mts` — optional-module wizard. The default pack stays on (Core, Media, Forms, Pages, Email Manager, rich editor, Consent). The wizard writes `starforge.modules.json` and runs `modules:sync` with `STARFORGE_MODULE_SOURCE=registry`, which installs the chosen `@seraxes/module-*` packages and runs `modules:generate`. Then `db:migrate`, `npm run starter` (logo, welcome page, main menu — only when those are still empty), owner signup through Better Auth, then `npm run build`. No `npm run seed`.
4. `scripts/install-service.mts` — write and start `starforge.service` and `starforge-host.service`, read TLS paths from the existing nginx server block for the hostname, write the nginx site (`client_max_body_size 12m`, forwarded headers), reload nginx. Finish only when `http://127.0.0.1:3000/api/health` and the public `https://…/api/health` both return `"ok":true`. `next start` is not listening for the first few seconds after port 3000 is free; the health check retries.

The whole tree is `chown -R starforge:starforge` after unpack. `media/` is created for the service user. Env and `media/` are not part of the package copy.

## Core package update

Two doors, one runner.

| Door | Command | Optional packs |
| --- | --- | --- |
| SSH | `sudo bash install.sh update` | `modules:sync` in the release tree |
| Settings → Modules, Core row | `install.sh core-update` (`--no-modules-sync`) | Reinstall the versions already pinned in `starforge.modules.json`. Do not take newer catalog versions. Do not rewrite the allowlist. |

Both call `scripts/install-update.mts`. The staged steps live in `runStagedCoreUpdate` in `scripts/lib/install-update.mts`.

Order:

1. Require the existing env file. Plan to leave it and `media/` unchanged. The three secrets must still match at the end.
2. Take the update lock.
3. Resolve the `stable` core version, download, extract, and require the unpacked version to match. Any failure here returns without stopping `starforge.service`.
4. Prepare `<install>.release`: delete any previous release dir, copy the live `starforge.modules.json` and `.npmrc` in, unpack the new core package there. `media/` is not copied. The unpack refuses a core tarball that contains real media files.
5. In `.release`, as `starforge`: `npm ci`, then either `modules:sync` (SSH update) or a pinned reinstall (Settings core-update), then `npm run build`. The live process keeps serving the old tree.
6. Only after that build exits 0: `systemctl stop starforge.service`, `db:migrate` from the release tree (shared database), exchange, `chown` the live tree to `starforge`, `systemctl start starforge.service`, delete `.release`.

The exchange moves these names from `.release` onto the live directory, and moves the old copies aside to `<install>.previous`:

`src`, `scripts`, `packages`, `public`, `package.json`, `npm-shrinkwrap.json`, `node_modules`, `.next`

It does not move `media/`, `.starforge/`, or `starforge.modules.json`. The release copy of the allowlist was seeded from the live file before unpack, and unpack writes that same file back inside `.release`. The live allowlist file stays the one that was already on the instance.

A failed build deletes `.release` and leaves the service running. A failed switch deletes a live path when one is in the way, then renames the aside path from `.previous` back, and starts the service again. There is no rollback command. A migration that already ran stays applied. `.previous` is what an operator can copy by hand.

No git pull, no seed, no second owner, no env edit.

During download, `npm ci`, sync or pinned reinstall, and build, the public site is still the old process. It shares CPU and RAM with a 2 GB build. The site is down from `systemctl stop` until `systemctl start` returns and Node accepts connections. nginx has nowhere else to send traffic in that window, so visitors get 502.

The progress labels in `CORE_UPDATE_PROGRESS` (`src/core/modules/modules-admin/task-progress.ts`) still list “Stopping service” before “Unpacking”. The runner reports the keys in execution order: download, unpack, npm-ci, build, stop, migrate, start. The console label follows the key just written. The percent ceilings were laid out for the old order.

## Pack install, update, and remove

Settings → Modules Install, Update, and Remove, and `bash install.sh modules apply <install|update|remove> <id>`. A batch is `modules apply batch <id>…` and still does one sync, one migrate, one build, and one restart.

The Next action (`src/core/modules/modules-admin/actions.ts`) checks app admin, then writes a JSON command to the host socket. It does not call `systemctl` and it does not write the allowlist. A missing socket stops before any allowlist write. Remove and Core Update require a typed confirm before the send.

`scripts/modules-apply.mts` then, under the update lock, with cwd = the live install directory:

1. For Install and Update, `npm view` each new or bumped `@seraxes/module-*` pin. The printed version must match. Remove skips this. Consent is skipped. A failed view does not write the allowlist.
2. Snapshot `starforge.modules.json`, then write the new allowlist on the live tree.
3. `npm run modules:sync` — rewrites root `package.json` dependencies from the allowlist, `npm install`, `modules:generate`. On a server the module source is the registry.
4. `npm run db:migrate` on the shared database, while the old process is still running.
5. `npm run build` in that same directory. Output is the `.next` the running `next start` is serving. Sync has already rewritten `node_modules` under that process.
6. `systemctl restart starforge.service`.

If a step throws after the allowlist write, the snapshot is written back. The database is not restored. Packages already installed by sync are not uninstalled by that restore. Remove does not drop `sf_*` tables. The planner refuses Remove for the default pack, a core particle, Core itself, and any id another installed pack still requires. One id per non-batch click. No seed, no second owner.

The accepted Core-floor rule (a pack version’s `core` range must be satisfied before the allowlist write) is not what `planModulesApply` enforces. The planner uses the row action from the last catalog check.

Public effect: from `modules:sync` through the end of `npm run build`, the live process and the compiler share one tree. Visitors hit a broken or restarting app for the whole compile, then again for the restart. A failed build has already migrated and has already been writing the live `.next`. Core update does not do this; pack apply does.

## What the Modules screen does after accept

The server action returns as soon as the host accepts. The page polls `GET /api/admin/modules-progress` once a second. That route is the Next app, reading `.starforge/modules-progress.json`.

The host writes `state: accepted` before spawn, and `state: done` or `failed` when `install.sh` exits. For a successful run, exit is after `systemctl start` or `systemctl restart` has returned. systemd treats the unit as started when the process is up. It does not wait for `/api/health`. The first-install health helper already treats the first seconds after port 3000 is free as “not listening yet”.

While those polls fail, the screen stays on the current document and, after a couple of misses, shows “Waiting for host…”. It does not hard-reload. A hard reload in that window is a nginx Bad Gateway page, and the Modules document is gone.

When the polled file says the task is complete, `ModulesManager` in `src/app/(frontend)/admin/settings/modules-manager.tsx` calls `router.refresh()` once. That is how the row is supposed to flip from Install to Remove, and how the admin nav is supposed to pick up the pack that just became enabled. The refresh is another request to the same Node process. If it lands while nothing is listening, the operator gets the Bad Gateway the poll path was written to avoid. If the process is up, the refresh still reloads the server tree under the operator so the buttons and nav match disk.

The host’s `done` write is what the page treats as finished. It is not a health check.

## What these scripts leave alone

- `/etc/starforge/starforge.env` on update and on pack apply. First install writes it once.
- `media/` on unpack and on exchange.
- `sf_*` data on Remove.
- A second owner, and `npm run seed`, on every update and pack apply. First install runs `starter` and one owner signup.
- Git. The server never clones the repository.
- A second Node, a second port, or an nginx upstream switch. Cutover is stop then start of the one unit.
- Loading a new pack into the already-running process.

## Paragraphs that are behind the scripts

[linux-install-plan](../ops/linux-install-plan.md) still says `install.sh update` stops the service and then unpacks over the app directory, and that `db:migrate` and `npm run build` run after that stop. The script downloads first, builds in `<install>.release` while the service stays up, and migrates only after the build has succeeded and the service has been stopped. The live-map installer row matches the script. Use the script order above for review.

## Code map

- Dispatcher: `install.sh`
- First install: `scripts/install-preflight.mts`, `scripts/install-core.mts`, `scripts/install-configure.mts`, `scripts/install-service.mts`
- Staged core update: `scripts/install-update.mts`, `scripts/lib/install-update.mts` (`runStagedCoreUpdate`, `exchangeReleaseIntoLive`)
- Pack apply: `scripts/modules-apply.mts`, `src/core/modules/modules-admin/apply-plan.ts` (`planModulesApplySteps`)
- Socket: `scripts/starforge-host.mts`, `scripts/lib/starforge-host.mts`
- Progress labels: `src/core/modules/modules-admin/task-progress.ts`
- Modules page poll and refresh: `src/app/(frontend)/admin/settings/modules-manager.tsx`, `src/app/(frontend)/admin/settings/modules-task-hydrate.ts`
- Lock: `scripts/lib/install-update-lock.mts`

# Part 2 — Smooth module install (plan, not built)

Pack apply should build beside the live site, switch by rename only while `starforge.service` is stopped, and mark the job done only when a loopback health check proves the new build and allowlist are the process that is listening. Core update already has the staged runner. Pack Install, Update, and Remove do not use it yet.

Pack apply writes `starforge.modules.json` on the live tree, then runs `modules:sync`, `db:migrate`, `npm run build`, and `systemctl restart` in the directory `starforge.service` is serving. Visitors get errors for the whole compile, then a 502 for the restart, because nginx has one upstream (`127.0.0.1:3000`).

Core update already builds in `<install>.release` while the service stays up, and only then stops, migrates, exchanges `src`, `scripts`, `packages`, `public`, `package.json`, the lockfile, `node_modules`, and `.next`, and starts. A failed build deletes `.release` and leaves the live tree alone. That exchange does not replace `media/`, `.starforge/`, or `starforge.modules.json`.

After the progress file says done, the Modules screen calls `router.refresh()`. That fetch goes through the same Node process that is restarting. A refresh that lands in the gap is a Bad Gateway. When the new process is already up, the refresh is still the moment the operator loses their place, so the row can flip from Install to Remove and the admin nav can show the new pack.

A running Next process will not grow a new pack in place. Allowlisted packs are compiled into the generated registry and registered once per process. A second runtime loader would be a new host, not an installer tweak.

```mermaid
flowchart LR
  subgraph today [Pack apply today]
    liveTree[Live tree]
    sync[modules sync and build]
    liveTree --> sync
    sync --> down[Public site errors for the whole build]
    down --> restart[systemctl restart]
  end
  subgraph staged [Core update already]
    release[Release directory]
    build[Build while old process serves]
    release --> build
    build --> switch[Short stop then exchange]
  end
```

## Decisions from review

Slice 1 still uses one exchange helper, shared with Core update.

**Migrate order follows a proof, not a guess.** The public locale layout is `force-dynamic`. Its `generateStaticParams` returns locale codes only. Its `generateMetadata` reads site settings from the database, and `GET /api/health` runs `select 1`. Slice 1 starts by proving whether `npm run build` opens the database. If it does not, migrate stays in the stopped window after the build, which is the Core update order. If it does, migrate runs before the build while the old process is still serving. Pack migrations on this path are expand-only either way. A failed migrate cannot un-apply SQL, and an old process can keep serving through additive tables. Destructive migrations are refused on this path.

**Proof result.** `npm run build` does not open a database connection. The db client refuses a connection while `NEXT_PHASE` is `phase-production-build`. A production build with that guard generated its pages and did not hit the refusal. `sitemap.ts` is force-dynamic, same as health, so Next does not prerender the handler that reads the database. Pack migrate stays in the stopped window after the build (`PACK_APPLY_MIGRATE_WINDOW` in `scripts/lib/pack-apply-migrate-order.mts`). The live pack-apply build is unchanged. Pack apply refuses migration SQL it would newly run when that SQL is not expand-only.

**Health must identify the new process.** Public `GET /api/health` stays `{ ok, service, database }`. It does not grow a module list. The installer polls a loopback check that reports a build id written by that build and the allowlist ids compiled into the registry. Done is written only when those match the release that was just exchanged. A site-settings off toggle is data. It is not a failed boot.

**Rollback is a rename.** Today a failed switch deletes a live path when one is in the way, then renames `.previous` back. Slice 1 renames the failed live names aside first, then renames `.previous` into place. It does not delete the failed tree first. One `<install>.failed` is kept for diagnosis until the next apply replaces it. Code rolls back. A migration that already ran stays applied.

**The allowlist moves in the same rename set as `node_modules` and `.next`.** Pack apply puts the new `starforge.modules.json` in that set. Core update keeps preserving the live file, because its release copy is the same bytes. A boot check compares the ids compiled into the running registry with the allowlist file on disk and refuses to serve a torn pair.

**Two-process overlap does not block this exchange.** Renames run only after `starforge.service` has stopped, so the serving process is not resolving chunks from the paths being moved. `starforge-host.service`, `media/`, and `.starforge/` stay on the install path. A `releases/<id>` plus `current` symlink would move the host unit’s script path and fork a second switch beside Core update. A later slice that overlaps two processes uses an nginx upstream include between two directories that stay put. It does not rename a directory a live Node was started from. If free memory cannot hold a second Node, that slice keeps the short restart.

**The compiler runs as `starforge`.** Same drop as Core update. The host helper keeps spawn on an argv array, rejects a module id that is not in the catalog, and still never lets the Next process call `systemctl`. After `npm view` and before any release write, Install and Update refuse when the installed Core does not satisfy that pack version’s `core` range.

## Target flow

```mermaid
flowchart LR
  floor[Floor and npm view]
  copy[Copy release]
  build[Build while live serves]
  stop[Stop service]
  switch[Rename exchange]
  health[Loopback identity health]
  floor --> copy --> build --> stop --> switch --> health
  health -->|match| doneNode[Write done]
  health -->|timeout| rollback[Rename previous back and write failed]
```

If the build-database proof fails, migrate moves to just before the build, and the stop window is only the rename and the start.

## Slice 1

- Copy the live tree to `<install>.release` with `cp -a --reflink=auto`. Reflinks are copy-on-write where the filesystem supports them, and a normal copy otherwise. Do not hardlink `node_modules`. Leave `media/` and `.starforge/` on the live tree. Copy `.next/cache` into the release so the build can reuse it. Uploads belong in `media/`. Confirm runtime writers do not store member files under `public/`. If one does, that path stays on the live tree the way `media/` does.
- Refuse to start the copy unless free disk can hold the live tree, the release copy, and one `.previous`. Keep one previous generation. The next apply replaces `.failed`.
- Write the new allowlist only inside `.release`. Run `modules:sync` and `npm run build` there, as `starforge`, at low CPU priority. The scope sets cgroup `CPUWeight` below the default and `MemoryHigh` near 3 GB. Do not pass `Nice=` or `OOMScoreAdjust=` to `systemd-run --scope`: a scope rejects those process settings with `Unknown assignment` and never starts the command. The child raises `oom_score_adj` above `starforge.service` and execs under `nice`. Do not set `MemoryMax` under the 2048 MB heap plus native overhead. A hard cap there kills the build.
- After the build exits 0, stop, migrate if the proof put migrate in this window, rename-exchange, start.
- Loopback health must report the new build id and the compiled allowlist ids. The Modules page patches the row in client state and refreshes once only after that match, so the admin nav can show the new pack. Session storage keeps the Complete console. While the check is failing, the poll treats a 502 HTML body as stay-and-retry. Add a test that this does not fall through to a hard navigation.
- Generate `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` once in the env file and preserve it the way the other secrets are preserved. Do not set a deployment id whose mismatch forces a full navigation.
- nginx gets a static `error_page` for 502 and 503, from a file outside the app tree, so the short gap shows a retry page when Node is down. The page is not shown while the build runs, because the old process is still serving.
- On health timeout or a failed start: rename the new tree to `.failed`, rename `.previous` back, start the old service, write progress `failed`.

## Failure matrix

- Floor refuse, `npm view` fail, or disk refuse: service stays up, live tree untouched, no release left behind, progress `failed`.
- Copy or build fails, including a build killed by a signal: delete the incomplete release, service stays up, live allowlist untouched, progress `failed`. No `.failed` tree is written. One left by an earlier apply stays.
- Migrate is not ordered before the stop (`PACK_APPLY_MIGRATE_WINDOW` is `after-build-stopped`). A migrate failure in that earlier window would leave the service up, delete `.release`, and leave the live tree untouched. Committed SQL stays committed.
- Migrate fails after stop and before the rename: start the old service, delete `.release`, leave the live tree untouched. Nothing has been renamed, so there is no `.previous` to put back and no `.failed` is written. Progress `failed`. Committed SQL stays committed.
- Exchange throws before any rename: start the old service, delete `.release`, leave the live tree untouched. An earlier `.failed` stays. Progress `failed`.
- Start fails or health times out after the rename, or an exchange that already moved names: rename those new live names to `.failed`, rename `.previous` back into place, start the old service, progress `failed`. Committed SQL stays committed.
- Health matches: progress `done`, one `.previous` remains, `.release` is removed.

## Tests

Planner tests: build cwd is `.release`, the live allowlist is unchanged until the rename, a failed build does not stop the service, the floor refuse happens before the release exists.

Failure injection: kill during build, fail migrate after stop, health timeout after start. A Core update run after a pack apply must leave the pack allowlist in place.

Build-database proof: `npm run build` either makes no database connection, or the migrate step is ordered before it.

Client test: a 502 HTML response on the progress poll and on the post-health refresh does not replace the Modules document with that HTML.

## Later

Overlap two processes with an nginx upstream include. Directories stay where they were started. Rollback of that cutover is repoint and restart. Skip it when free memory cannot hold a second Node. Do not hot-load pack routes into the running process.
