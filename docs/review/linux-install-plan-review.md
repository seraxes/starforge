---
kind: plan
last_verified: 2026-12-05
---
# Linux installer plan: review, audit, and proposed decisions

Review of [linux-install-plan](./linux-install-plan.md) against the always-applied rules, the live map, the ops docs, and the accepted decisions. Written as a handoff for Cursor.

## How to use this file

- This file is a proposal. It does not override the [live map](../project-context/docs/architecture-current.md) or any rule. Nothing in "Proposed decisions" is accepted until it is recorded with the [decision template](../project-context/docs/decision-template.md) and copied into the matching rule, the live map, and the owner README ([AGENTS](../../AGENTS.md)).
- Do not start `install.sh`. The live map gates it on every optional module being a published package.
- Work one slice per chat and stop when that slice's checks pass. The slice list is at the end.
- Do not touch generated files, `docs/archive/`, or `scripts/module-boundary-allowlist.json`. Do not add allowlist rows.
- Do not invent a rollback command. [deploy](./deploy.md) says so.
- Items marked **Verify in code** were inferred from docs only. The reviewer did not see the source tree. Check them before acting.

## Verdict

The plan is strong on scope. It leaves Node, Postgres, Redis and nginx to the operator, keeps the secret rules, avoids `npm run seed`, and sets distinct secrets. It is not ready to build.

- Nine steps would fail or damage a real server (A1–A9).
- Several parts conflict with accepted decisions or boundary rules (B1–B12).
- The preflight and hardening rules are too loose to enforce the floors the plan states (C1–C14).
- The package gate leaves its main mechanisms undefined: the core download, the SDK that replaces `@/core` imports, and package migrations.

## What the plan already gets right

| Plan claim | Source that confirms it |
| --- | --- |
| Required prod env keys, 32-char minimum, placeholder rejection | [production-env-checklist](./production-env-checklist.md) |
| Seed never runs in production; distinct secrets; no payments-key fallback | [sf-security](../../.cursor/rules/sf-security.mdc) rules 2–4 |
| `STARFORGE_TRUSTED_PROXY_HOPS=1` behind one nginx | sf-security rule 5, checklist |
| nginx `client_max_body_size 12m` matches `bodySizeLimit` | [design-security](../project-context/docs/design-security.md) |
| Health response shape | [deploy](./deploy.md) |
| Postgres 16, Redis 7 floors | CI (`design-data-deploy` migrate job) |
| Database not reachable from the internet | [preferences](../project-context/preferences.md) |
| Environment screen read-only in production | [production-env-checklist](./production-env-checklist.md), admin-env-editor-plan |
| Default pack list | [live map](../project-context/docs/architecture-current.md), Open work row "Linux server installer" |

## A. Would fail or cause damage on a real server

| ID | Finding | Action |
| --- | --- | --- |
| A1 | `install.sh` is copied into the target directory first, so `git clone` into "the current directory" refuses a non-empty directory. | Superseded if D1 is accepted. Otherwise use `git init`, `remote add`, `fetch --depth 1`, `checkout`. |
| A2 | The env file is loaded only for `db:migrate`. `modules:sync` and `npm run build` need it too. `NEXT_PUBLIC_APP_URL` is inlined at build time and Next reads `.env*` from the project directory, not `/etc/starforge`. The same applies to the build in `update`. | Export the env file for every npm step. Resolve with B9. |
| A3 | Re-running is not safe. The plan says re-run to continue, but nothing records the failed step. Step 7 would regenerate secrets. A new `SF_PAY_CREDENTIALS_KEY` makes stored merchant credentials unreadable. A new `BETTER_AUTH_SECRET` logs everyone out. Step 9 fails because the owner exists. | Add a state file, an `flock` lock, and a per-step "already done" check. Never overwrite an existing env file. |
| A4 | `sudo bash install.sh` runs `npm ci` and `build` as root. That creates root-owned `node_modules` and `.next` and runs lifecycle scripts as root. `sudo` also resets `PATH` and strips `NODE_AUTH_TOKEN`. An nvm Node may pass preflight and be invisible to the service. A directory under a 750 home may be unreadable by `starforge`. | Run npm steps as `starforge`. Chown after any root step, including `update`. Record the absolute Node path in the unit. Test that `starforge` can run it and read the directory. |
| A5 | A fresh database needs the `payload` schema before `db:migrate`. [deploy](./deploy.md) says CI creates it first "when needed". The local Compose init script creates it. [launch-fix-plan](../project-context/docs/launch-fix-plan.md) L2 keeps that step until the migrate script no longer needs it. Plan step 6 creates the role and database but not the schema. | Add `CREATE SCHEMA IF NOT EXISTS payload` to step 6 and grant the app role rights on it. **Verify in code**: read `scripts/db-migrate.mts`. |
| A6 | Credentials are collected only at install time. `update` needs them again. A token in a clone URL lands in `.git/config` and in `ps`. | Store the registry token in a root-only `600` file or prompt on every update. Never put it in a URL or flag. |
| A7 | `update` stops the service first, then fetches. A network or auth failure leaves the site down. `git reset` can conflict with a tracked `starforge.modules.json` or lockfile changed by `modules:sync`. Module packages are not pinned to a tested core. Migrations are forward-only. | Fetch and verify before stopping. Restart the old service if any step fails. Take a `pg_dump` of both schemas first, as the [deploy runbook](../project-context/docs/design-data-deploy.md) does. Pin module versions in `registryPackages`. A pre-update dump is not a rollback command. Its destination is `TODO(owner)` in [backup-restore](./backup-restore.md). |
| A8 | Step 12 writes a `listen 443 ssl` vhost. A missing certificate makes `nginx -t` fail before step 13 can explain why. The health check on the public URL fails when DNS is not pointed yet. | Check certificate paths before writing the vhost. Health-check `127.0.0.1:3000` first, then the public URL. Decide whether ACME is in v1 (D8). |
| A9 | No SMTP, no recovery login, and a generated password printed once. A lost password means editing the database. | Add `install.sh reset-admin` as a server-side script. See D6. |

## B. Conflicts with rules, decisions, or the live map

| ID | Finding | Evidence | Action |
| --- | --- | --- | --- |
| B1 | The Accounts section invents a role matrix. It adds an "owner" above developer and rules such as "only the owner can delete a developer" and "admins cannot delete developers or the owner". | [2026-11-22-staff-bypass-limits](../project-context/docs/decisions/2026-11-22-staff-bypass-limits.md) accepts developer > admin > manager > moderator and says do not invent the admin or manager matrix. [sf-staff-bypass](../../.cursor/rules/sf-staff-bypass.mdc) law 4 requires an accepted live-map decision for any narrower staff gate. [2026-11-16-acl-levels-and-audit](../project-context/docs/decisions/2026-11-16-acl-levels-and-audit.md) keeps role changes app-admin. "Owner" also collides with `TODO(owner)` and ownership-gated actions. | Remove the matrix from the installer plan. Move it to a parked draft decision. The installer creates the first developer-admin (D6). **Verify in code**: `STARFORGE_SEEDING` and `signUpEmail` appear only in this plan. |
| B2 | "The package does not import the host through `@/`" collides with the boundary rules. | [design-module-boundary](../project-context/docs/design-module-boundary.md) section 5: modules import Core through `@/core` and `@/core/<port>`. Drizzle globs `src/modules/*/schema.ts`. [sf-atomic-guardrails](../../.cursor/rules/sf-atomic-guardrails.mdc) laws 1 and 3. | Needs D3 and D4. A change to a published pack's boundary needs the rule, live-map and README update. |
| B3 | A git clone of this repository cannot be the core download. It carries `src/modules/*` and `packages/module-*`. The plan admits "publishing is not enough" but names no mechanism. | [module-install-packages](../project-context/docs/module-install-packages.md), the plan's Package gate. | See D1. |
| B4 | Consent is in the default pack that "stays in the core download". It is also a registry package (`@starforge/module-consent`). The plan says registry installs happen "when chosen", so a registry install of Consent would need a token on every install. | Live map; module-install-packages. | See D2. |
| B5 | "Each optional module" has no defined scope. The tree also has default-off Fleet, Support and Onboarding, and the live map has parked or unbuilt packs. Notice bar is listed as optional but the live map calls it a site pack. | Live map Parked row; sf-architecture. | See D5. |
| B6 | The default pack is enforced only by the installer. Only Media is `required: true` in its manifest. Anyone can later deselect Forms or Pages in the wizard. | Plan, Default pack section; [module-toggle-architecture](../project-context/docs/module-toggle-architecture.md). | Enforce at the source: mark default-pack manifests required, or have the wizard refuse to drop them. Update the live map. |
| B7 | Preflight accepts Node 24 from 24.22.1 but CI runs only Node 22. | [deploy](./deploy.md). | See D7. |
| B8 | The first-run state is undefined. The migrate flow in module-install-packages assumes a seed; the installer skips it. Public pages come from Pages through the layout, with no hard-coded home. Step 14 checks only `/api/health`. | design-data-deploy ("runtime `ensure*Seeded()` stays idempotent"), preferences. | **Verify in code**: what `/`, `/login` and `/admin` return on an unseeded site. Add those checks to the finish step. |
| B9 | The repo convention is a gitignored `.env.local` overlay. The plan uses `/etc/starforge/starforge.env`. A gitignored file already survives `git reset --hard`. | [backup-restore](./backup-restore.md), admin-env-editor-plan. | Pick one. If `/etc` stays, say why in the plan. Either way, load the same file for migrate, sync and build (A2). |
| B10 | No slices, no tests, no docs plan. `AGENTS.md` requires one slice per chat. [sf-definition-of-done](../../.cursor/rules/sf-definition-of-done.mdc) requires registered success and failure tests. Bash is outside `test:unit`. module-install-packages has a stale requires graph that lacks Pages, Social, Documents and Onboarding, and the plan cites it. | AGENTS; sf-definition-of-done. | Put logic in `scripts/*.mts` with a thin bash bootstrap. Add a slice list (below). Cite the live map for edges. Update the live-map row and run `check:docs`. |
| B11 | Lexical is optional while the rich editor is default. It reads as a contradiction. | Live map: TipTap is default; Lexical keeps `@payloadcms/richtext-lexical`. | Add one sentence and a link. |
| B12 | Email-based promotion is permanent. `STARFORGE_ADMIN_EMAILS` promotes "on signup / seed / next request". Email verification is code default off and the installer leaves it off. If the owner row is ever deleted, anyone who registers that address takes admin and developer rights. | production-env-checklist; hardening-action-plan. | Print a post-install reminder to enable verification once SMTP works. Revisit with the auth slice. |

## C. Preflight, hardening, and testing

| ID | Item |
| --- | --- |
| C1 | Parse real versions. "Accepts a connection" does not enforce Postgres 16, `PONG` fails when Redis has a password, "binary runs" does not enforce nginx 1.18. Report all failed rows at once, not only the first. |
| C2 | "Free RAM 8 GB" is volatile. `--max-old-space-size` is a ceiling, not a requirement. Check `MemAvailable` plus swap and allow an explicit override flag. |
| C3 | Add checks for root, systemd, disk space, ports 80, 443 and 3000 free, DNS for the site URL, `curl`, `openssl` and `psql`. Confirm Postgres and Redis are bound to loopback. The plan only states it. |
| C4 | Do not accept the owner password, the registry token or the Postgres admin URL as flags. Use env vars, files or stdin. For local Postgres, `sudo -u postgres psql` over peer auth avoids an admin password. |
| C5 | Env file: `root:starforge`, mode `640`, directory `750`. systemd `EnvironmentFile` parsing differs from shell sourcing, so generate hex secrets and URL-safe database passwords. |
| C6 | Unit: run `node` on the Next binary directly instead of `npm run start`, which can orphan children on stop. Give the service user a writable cache home. Consider `NoNewPrivileges` and `ProtectSystem`. |
| C7 | nginx: add `proxy_http_version 1.1`, a port 80 redirect, and `X-Real-IP $remote_addr`. Hops=1 assumes nginx is the edge, so it breaks behind Cloudflare or a load balancer. Say so. |
| C8 | **Verify in code**: if any migration runs `CREATE EXTENSION`, a non-superuser app role fails. Create the extensions in step 6. |
| C9 | Print a warning at the end to back up the env file. Losing it loses the payments key. Backup schedule and target are still `TODO(owner)` in [backup-restore](./backup-restore.md). |
| C10 | Write a redacted log file and add a dry-run flag. |
| C11 | Name supported distros. nginx layout (`sites-available` vs `conf.d`) and SELinux differ on RHEL-family systems. |
| C12 | GitHub Packages: as far as the reviewer knows it accepts only classic PATs for npm, tied to one person, so use a dedicated machine user. The `@starforge` scope must match the GitHub org name. Verify. |
| C13 | `/api/health` reports the database only. The dashboard glance probes Redis and media ([scale](./scale.md)). Re-check Redis after start. |
| C14 | Tests: clean VMs on Ubuntu 22.04, 24.04 and Debian 12. `shellcheck`. Run twice and expect no changes. Kill at each step and re-run. An update test with a real migration. |

## Proposed decisions (not accepted)

Each needs a record in `docs/project-context/docs/decisions/` before work depends on it.

### D1. Core download: a CI-built core tarball on GitHub Packages
- CI exports Core, the scripts, the default pack and its packages, and nothing optional.
- The installer fetches it with the same `NODE_AUTH_TOKEN` it already needs for modules. One credential, one `.npmrc`, semver pinning and integrity from the registry.
- Update swaps the app directory and keeps `media/` and the env file. No git on the server.
- Rejected: a separate core repo (two repos drift) and a GitHub Release asset (a private-repo asset needs a broader token than `read:packages`).
- **Verify**: that GitHub Packages handles a tarball of this size.
- Update: rule `sf-architecture` Install section, live map, module-install-packages.

### D2. Consent ships inside the core tarball
- Install it as a `file:` dependency from the bundled `packages/module-consent`.
- A token is needed only when the operator picks optional modules, as the plan already says.
- Update: plan and live-map row. No new record needed beyond D1.

### D3. A thin `@starforge/core-sdk`, piloted by extracting Audit
- It holds the port types and accessors packs use through `@/core/<port>`: RateLimiter, Mailer, MediaStorage, `AccessViewer`, db helpers.
- The host supplies the implementations at boot.
- Source stays in the monorepo `packages/`, where `check:atomic` and ESLint scan it before publish. Add an ESLint rule that bans `@/` inside `packages/`.
- Each pack declares a compatible SDK range in its manifest.
- Rejected: a host peer with `@/` aliases, because it ends the independence the gate is trying to create.
- Update: rule `sf-architecture` and `sf-atomic-guardrails`, live map, owner README, design-module-boundary.

### D4. Each pack ships its own migrations
- `db:migrate` runs Core first, then each installed pack's migrations in `requires` order, each with its own tracking table.
- Extend `check:migrations` to scan `packages/*`.
- **Verify in code**: how pack migrations are organised today, and that the Drizzle migrator supports a custom tracking table.

### D5. "Each optional module" means the 16 in the plan
- The wizard lists only published packages.
- Fleet, Support, Resources, Inspection, Chat, Shop, Scan and Ledger join when built and extracted.
- Keep notice bar in the optional list.
- Update: live-map row.

### D6. No owner role yet. The installer creates the first developer-admin
- That means `role=admin` plus the email in both `STARFORGE_ADMIN_EMAILS` and `STARFORGE_DEVELOPER_ADMIN_EMAILS`.
- Park the owner matrix and recovery login as a draft decision for the auth slice.
- Add `install.sh reset-admin` as a server-side script.
- Print a reminder to enable email verification after SMTP works.

### D7. Node 22 only for v1
- Preflight accepts only `^22.23.4`. Widen it when CI has a Node 24 job.
- Document that preflight is deliberately stricter than `engines`.

### D8. TLS (open)
- Decide whether ACME or certbot is in v1 or bring-your-own certificate only. The reviewer has no pick. ACME removes a hard wall for most operators but adds a dependency. Record the choice.

## Slice list

One slice per chat. Each ends when its checks pass: `npm run lint`, the registered `test:unit` files for the area, `npm run check:docs`, and `npm run check:atomic` or `npm run check:migrations` where a manifest, schema or public door changed.

| Slice | Scope | Done when |
| --- | --- | --- |
| P0 | Docs only: fix the plan (A5 schema step, D2, D5, D7, B11, B1 removal, B10 slices). Update the live-map row. | `check:docs` passes. Plan matches decisions as proposed. |
| P1 | Record D1, D3, D4 and D6 as decisions. Copy each into the rule, live map and README it names. | Each decision has a record, an updated rule and a live-map row. |
| P2 | Verify-in-code pass: A5, B8, C8, D1, D4, `STARFORGE_SEEDING`, `signUpEmail`, Node 22 vs 24. Report findings only. | Each Verify item has a yes, no or changed answer in the live map. |
| P3 | `@starforge/core-sdk` and the Audit extraction pilot: package, `packages/` ESLint rule, manifest-index, `registryPackages`, publish. | Audit installs from the registry. `check:atomic` passes on `packages/`. |
| P4 | Package migrations (D4) and `check:migrations` over `packages/*`. | A pack's tables migrate from the package on a clean database. |
| P5 | Core tarball build and publish (D1), with Consent bundled (D2). | A clean directory unpacks Core and the default pack with no optional-module source. |
| P6 | Extract the remaining optional modules in `requires` order. One pack per chat. | Each is published and listed in `registryPackages`. Gate met. |
| I1 | Bootstrap plus TS preflight: C1–C3, state file and lock (A3). | One failure-path test per preflight row. |
| I2 | Database and env: step 6 (A5, C8), env file (A2, B9, C5), secrets (C4). | Re-run changes nothing and never rewrites secrets. |
| I3 | Owner account (D6), `reset-admin`, migrate, build under the service user (A4). | Owner signs in. Unseeded first-run check (B8) passes. |
| I4 | systemd, nginx, TLS, health (C6, C7, A8, D8). | `https://` health is `ok:true`. Local health checked first. |
| I5 | `update` (A6, A7) with a pre-update dump. | An update with a real migration and a forced failure both leave the site up. |
| I6 | VM test matrix and docs: C14. Convert the plan to `kind: reference`. | Matrix passes on the three distros. |

P6 must finish before I1 starts, per the live map's gate. P0–P5 can run in the order shown.
