---
kind: plan
last_verified: 2026-12-21
---
# Linux installer

Spec. Work order: [linux-install-build-plan](./linux-install-build-plan.md). Installer I1–I5 are in tree: `install.sh` (no args) runs preflight → core → configure → service; `install.sh update` downloads before stop (`scripts/lib/install-update.mts`).

The installer downloads the default pack, then adds only the optional modules the operator chose. It does not install Node, Postgres, Redis, or nginx. It checks them and stops when one is missing or too old. It also requires the nginx site and a live HTTPS domain before it runs. A server whose domain is not live is a later upgrade. Accepted: [2026-12-06-installer-requires-live-domain](../project-context/docs/decisions/2026-12-06-installer-requires-live-domain.md).

Sources: [deploy](./deploy.md), [production-env-checklist](./production-env-checklist.md), [module-install-packages](../project-context/docs/module-install-packages.md), [architecture-current](../project-context/docs/architecture-current.md). The script calls the commands CI already runs: `npm ci`, `npm run db:migrate`, `npm run build`, `npm run start`.

## Package gate

Do not write `install.sh` until this is true.

Each optional module is a published `@seraxes/module-*` package on GitHub Packages. Audit is the first extraction. The next pack waits until every pack it `requires` is either in the default pack or already published. Social waits until Profiles is a package. Forms, the rich editor, Email Manager, and Media are already in the default pack.

A particle ships inside the module it belongs to. Event particles go in Events. Social particles go in Social. The form particle stays with Forms. Cookie settings stay with Consent. Notice bar has no module of its own and is already `@seraxes/module-notice-bar`. Menu, logo, page content, and the other host particles stay in Core.

The pattern is notice bar. Implementation lives in `packages/module-<id>`. Core keeps a thin manifest. `starforge.modules.json` gets a `registryPackages` row. `src/modules/manifest-index.ts` must not import that pack's implementation. Publish to `https://npm.pkg.github.com`.

A module package may import Core the same way an in-repo module does: `@/core` and `@/core/<port>`. Another pack is reached only through `@/modules/<id>/api` or `api.server`. These packages run inside this app, and the app build resolves `@/`. There is no second `@seraxes/core-sdk`. Notice bar does not import Core because it does not need a port. Audit and the later packs do, and they use the ports that already exist.

The server never clones this git repository. Not a full clone, and not a shallow clone. The core download is a published package that contains the default pack and no optional-module source. Cloning the repository would still download those folders, so the installer does not do it.

## How it is run

Copy `bootstrap.sh` into the directory where the site should live. Put a GitHub token that can read packages in `/etc/starforge/npm-token` (mode 600). Then:

```bash
sudo bash bootstrap.sh
```

That file is the only one you copy. It downloads `@seraxes/core` from GitHub Packages, unpacks it, and runs `install.sh` from inside the package. It does not run `git clone`. Consent is inside that package, so a basic install does not download it separately. Optional modules are separate packages, installed only when chosen. `NODE_AUTH_TOKEN` is required for the private core package and for each optional package. A deploy key is not required.

## What the server already has

The script does not install or upgrade these. It prints the failed row and exits. The next run starts the checks again.

| Check | Floor | Pass rule |
| --- | --- | --- |
| Node.js | `^22.23.4` or `>=24.22.1` | Same range as `package.json` `engines`. Newer releases that satisfy it pass, including later 22.x and Node 24.22.1 or newer. Node 23 fails. CI runs Node 22; that does not cap the installer. |
| PostgreSQL | 16 or newer | The server accepts a connection. 17 passes. |
| Redis | 7 or newer | `redis-cli ping` returns `PONG`. |
| nginx | 1.18 or newer | The binary runs and the service is up. The repo does not pin nginx. 1.18 is the reverse-proxy baseline. |
| Free RAM | 2 GB | Heap floor is 2048 MB. Above that, `npm run build` sizes `--max-old-space-size` from MemAvailable minus 2 GiB reserve and 1 GiB headroom. Less than 2 GiB free stops the install. |

Redis is on this server and listens on `127.0.0.1` only. Postgres may be on this server or another. A loopback database must listen on `127.0.0.1` only. A `DATABASE_URL` whose host is not loopback is a remote database: the installer checks that it accepts a connection and is version 16 or newer, and it does not require Postgres to be installed here. The database port on that other machine must not be open to the public internet. The app database role is its own role, not the Postgres superuser. When the operator passes a Postgres admin URL, the script creates that role and database. It does not install Postgres.

Video upload needs `ffmpeg` and `ffprobe` on the `starforge` service user `PATH`, or `FFMPEG_PATH` in the install-dir `.env`. That pair is not a preflight row. The installer does not install ffmpeg, and `npm install` does not download it. Missing ffmpeg does not stop the install. Image upload still works. Media → Settings reports ready or missing.

## Default pack

Every install includes this. The wizard cannot turn any of it off. Today only Media is `required: true` in its manifest. The installer treats the whole set as always on.

| Piece | Where it lives |
| --- | --- |
| Auth, users, settings, dashboard, site chrome, module installer, skin, navigation, localization | Core, including `src/core/skin`, `src/core/nav`, `src/core/i18n`, `src/core/localization` |
| Media | `product:media` |
| Forms | `product:forms` |
| Pages | `product:pages` |
| Email | Core Mailer for sending, plus `product:email-manager` for templates and rules |
| Rich editor | `product:rich-editor`. Pages and Email Manager require it |
| Consent | `product:consent`. Shipped inside the core package (`file:packages/module-consent`). Always installed. Not a separate download. |

## Optional modules

The operator may add these. A chosen module pulls in each module it `requires`.

Events, Social, Payments, Subscriptions, Maps, Profiles, Marketplace, Onboarding, Documents, Ads, Search, Redirects, PWA, Audit, Lexical, notice bar.

`npm run modules:wizard` writes `starforge.modules.json` and runs `modules:sync`. The default pack stays selected. The operator toggles only optional modules. Sync installs the chosen `@seraxes/module-*` packages from GitHub Packages (`STARFORGE_MODULE_SOURCE=registry`). An install that leaves a module off does not download it.

## Layout

| Path | What |
| --- | --- |
| The directory `install.sh` was copied into | Unpacked core package. Owned by the service user (`starforge`) after install and after every update (`chown -R`; locked — [sf-install-tree-ownership](../../.cursor/rules/sf-install-tree-ownership.mdc)). Not a git clone. |
| `media/` in that directory | Local uploads. Writable by the service user. Unpack and update must not delete it. |
| `.env` in the install directory | The only live env file. Mode `600`, owned by `starforge`. Copies sit beside it as `.env.bak` and `.env.bak.prev` (mode `600`). A missing file is copied once from `/etc/starforge/starforge.env`. |
| `starforge.service` | systemd unit. `WorkingDirectory` is that directory. `NODE_ENV=production`. `Restart=on-failure`. `ExecStart` uses the absolute Node path from preflight. |

The service user is `starforge`, with no login shell. nginx does not run Node. systemd is already part of Linux. The script only adds a unit file so the server starts Starforge on boot and restarts it if it exits. The unit runs `npm run start -- -H 127.0.0.1 -p 3000`. The script does not create an SSH account. The person who runs the installer already has server access. That person is the owner.

## Env file

The script writes the minimal file. It generates three secrets that differ from each other. None may be empty, shorter than 32 characters for the two signing secrets, or a `dev-only` / `change-me` placeholder. Production boot throws on those (`src/core/env/validate.ts`).

- `DATABASE_URL`
- `REDIS_URL`
- `PAYLOAD_SECRET`
- `BETTER_AUTH_SECRET`
- `SF_PAY_CREDENTIALS_KEY`
- `BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL`, both the `https://` site URL
- `STARFORGE_TRUSTED_PROXY_HOPS=1`
- `STARFORGE_ADMIN_EMAILS` set to the owner address
- `STARFORGE_DEVELOPER_ADMIN_EMAILS` set to the same address
- `NODE_AUTH_TOKEN` is asked at install time for GitHub Packages. It is not written into this file.

`REDIS_URL` is set so rate limits and the auth session mirror use Redis. `STARFORGE_CONTENT_CACHE` stays unset, so the one Node process keeps Next's page cache.

Left unset: SMTP, Resend, S3, OAuth, `STARFORGE_ENV_EDITOR`, `STARFORGE_ALLOW_PRODUCTION_SEED`. Unset `STARFORGE_ENV_EDITOR` leaves Chrome → Environment writable after the developer-admin unlock. The owner can also edit `<install>/.env` on the server and restart. After each usable read the guard copies the file to `.env.bak` and keeps the previous copy as `.env.bak.prev`. If the live file is missing or overwritten with placeholder secrets, the guard restores the newest usable copy. A usable live file is left as it is. Decisions: [2026-12-22-env-file-backup](../project-context/docs/decisions/2026-12-22-env-file-backup.md), [2026-12-23-live-env-in-install-dir](../project-context/docs/decisions/2026-12-23-live-env-in-install-dir.md).

## Accounts

The first account is the owner. The owner is a normal user with the highest protection, not a shared backdoor login. The installer asks for name, email, and password. The password is entered twice, must be at least 8 characters (`src/core/auth/schemas.ts`), and is never written into the env file. A blank password is generated and printed once on the terminal.

After migrations, `npm run starter` writes the base starter when the site is still empty: the default logo, one published welcome page (slug `home`), and the Main menu item Welcome as the site root. That is not `npm run seed`. It creates no users. A later run does not rewrite a page or menu that is already there. `install.sh update` does not run it.

A repo script then creates the owner through Better Auth `signUpEmail`. That one process sets `STARFORGE_SEEDING=1`, the existing bypass when public registration is off. The signup hook then sets `role=admin` and `cmsAccess` because the email is in `STARFORGE_ADMIN_EMAILS`. The same email is written to `STARFORGE_DEVELOPER_ADMIN_EMAILS`. The script does not insert into `sf_users` by hand. It does not run `npm run seed`. Seed is refused when `NODE_ENV=production` unless `STARFORGE_ALLOW_PRODUCTION_SEED=1`, and this installer never sets that.

## Owner, developer, and admin

Three staff roles. The installer creates only the owner. Developers and admins are created later in the backend.

Today the app has app admin and developer-admin (an app admin whose email is in `STARFORGE_DEVELOPER_ADMIN_EMAILS`). It has no owner role and no delete protection. [2026-11-22-staff-bypass-limits](../project-context/docs/decisions/2026-11-22-staff-bypass-limits.md) still says developer is the highest role. This table is the target. An auth decision has to accept an owner above developer before the product enforces it. Until then the installer only creates the first user and puts that email on both admin lists.

| | Owner | Developer | Admin |
| --- | --- | --- | --- |
| What they are | The first account. One owner. A normal user, not a shared login. | A staff user the owner trusts with the server. | A staff user for the backend. |
| Backend | Full backend, including the media library. | Full backend, including the media library. | Full backend, including the media library. |
| Environment and script fields | Yes. Can edit the env file and the script fields (custom HTML, CSS, and JS). | Yes. Same env screen and script fields. | No. Those stay closed unless that admin's email is added to `STARFORGE_DEVELOPER_ADMIN_EMAILS`. |
| Server | Assumed to have SSH. Can upgrade and fix the app on the machine. | Assumed to have SSH. Can upgrade and fix the app on the machine. | No server access from the app. SSH is not granted here. |
| Recovery | The recovery secret lives only in the env file. It is the way back in when the owner cannot open administration. No screen shows it. | Can read that file only if they already have SSH. | Cannot read the env file. |
| Can delete | Developers and admins. | Admins. Not the owner. Not another developer. | Other admins. Not a developer. Not the owner. |
| Can be deleted by | The owner, using the recovery secret. No other role. | The owner only. | A developer or another admin. |

The recovery secret is added to the env file in the auth slice that teaches the app to honor it. This installer does not invent that login. Later admins are created in the backend. The installer does not create them.

## Installer rules

- Report every failed preflight row, then stop.
- A second run continues. It does not generate new secrets and does not overwrite `<install>/.env`.
- `npm ci`, `modules:sync`, `db:migrate`, and `npm run build` run as the `starforge` user, with the env file exported. `NEXT_PUBLIC_APP_URL` is read at build time.
- The unit's `ExecStart` uses the absolute Node path that passed preflight.
- The GitHub token is not an argument, not part of a URL, and not a key in `starforge.env`. It stays in a root-only file used for npm.
- The owner password is not an argument.
- Do not create a `payload` schema. Migrate drops one if an old database still has it.
- Read `ssl_certificate` and `ssl_certificate_key` from the existing nginx server block for the site hostname. If no block matches, or those files are not on disk, say the domain is not set up and stop. That run is not finished. Do not ask for paths.
- After start, check `http://127.0.0.1:3000/api/health` first. The install is finished only when the public `https://` URL also returns `"ok":true`.
- Update downloads the new core package before it stops the running service. If that download fails, the old site stays up.

## Install order

1. Preflight. Report every failed row, then stop.
2. Questions, or the same values as flags: site URL, Postgres admin URL or an existing `DATABASE_URL`, Redis URL, owner name, email, and password, and the GitHub Packages token when `/etc/starforge/npm-token` is missing. Certificate paths are not questions.
3. Download the published core package and unpack it into the current directory. Do not clone the git repository.
4. `npm ci`, so the wizard can run.
5. Module wizard for optional modules only. The default pack stays on. The wizard writes the allowlist and runs `modules:sync`, which installs the chosen packages.
6. Create the database role and database when an admin URL was given.
7. Write `<install>/.env`.
8. `npm run db:migrate` with that file loaded.
9. Create the owner account.
10. `npm run build` with that same file loaded.
11. Install and start `starforge.service`.
12. Read `ssl_certificate` and `ssl_certificate_key` from the existing nginx server block for the site hostname. If no block matches, or those files are not on disk, say the domain is not set up and stop unfinished. Do not prompt for paths.
13. Write the nginx site with those paths and reload nginx. Proxy to `127.0.0.1:3000`. Set `Host`, `X-Real-IP`, `X-Forwarded-For`, and `X-Forwarded-Proto`. Set `client_max_body_size 12m` to match `experimental.serverActions.bodySizeLimit` in `next.config.ts`. Production boot requires `https://` unless `STARFORGE_SECURE_COOKIES=0`. This installer does not set that escape.
14. `GET http://127.0.0.1:3000/api/health` returns `"ok":true`, then the public `https://` URL does too. Print that URL. The owner signs in with the account from step 9. A failed public check does not mark the install finished. Run `install.sh` again in the same directory after the nginx site or DNS is fixed.

Background jobs stay inside that one Node process. There is no second worker.

## Update

From the install directory:

```bash
sudo bash install.sh update
```

Download the new core package first. If that download fails, do not stop the running service. Then stop the service, unpack over the app directory, `npm ci`, `modules:sync`, `db:migrate`, `npm run build`, and start the service. Do not change `<install>/.env` or `media/`. There is no git pull and no rollback command. A migration that already ran stays applied. Putting the previous core package back and building again is a manual recovery, not a script.

## Later

- Browser installer on a server whose domain is not live. The in-tree browser installer requires the live domain. Plan: [browser-installer-plan](./browser-installer-plan.md).
- Docker as the installer.
- Caddy beside nginx.
- Creating the private network or tunnel to a Postgres on another server. The installer accepts that `DATABASE_URL`. It does not open the port or build the tunnel.
- Owner delete-protection and the recovery-secret login.

## Out of this plan

Installing or upgrading Node, Postgres, Redis, or nginx. Apache. SMTP, S3, OAuth, email DNS, backups, and turning email verification on. A second Node process, a job worker, and `STARFORGE_CONTENT_CACHE=redis`. Creating SSH users or extra admin accounts.

## Facts the script must not violate

- Cross-pack calls stay on `@/modules/<id>/api` or `api.server`. The installer does not fork Forms, Email, Media, or Pages.
- Do not run `npm run seed`.
- Do not hand-edit `src/generated`. `modules:generate` runs from `modules:sync` and from `prebuild`.
- `PAYLOAD_SECRET`, `BETTER_AUTH_SECRET`, and `SF_PAY_CREDENTIALS_KEY` stay distinct. Production has no payments-key fallback.
- `STARFORGE_TRUSTED_PROXY_HOPS=1` because nginx is the single proxy. The app prefers `X-Real-IP`.
- Local media root is `<checkout>/media` (`src/core/media/storage/local.ts`).
