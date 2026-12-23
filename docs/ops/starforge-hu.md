---
kind: reference
last_verified: 2026-12-22
---
# starforge.hu

Live site: `https://starforge.hu`. Cloudflare fronts it. The origin hostname is `asn-web`. SSH from this workstation is `root@209.38.113.139` (the agent key is already loaded).

| | |
| --- | --- |
| App | `/var/www/starforge` |
| Env | `/var/www/starforge/.env`. Copies: `.env.bak` and `.env.bak.prev`. `starforge.service` restores a missing or placeholder-overwritten file from those copies before Node starts. If `.env` is missing, the guard copies `/etc/starforge/starforge.env` once. |
| Service | `starforge.service` (user `starforge`, Node on `127.0.0.1:3000`). `ProtectSystem=strict` with `ReadWritePaths` for `media/`, `data/`, `.starforge/`, `.next/`, `node_modules/`, `.env`, `.env.bak`, and `.env.bak.prev`. Live drop-in `starforge.service.d/data-rw.conf` adds `data/` until the next unit rewrite from install ships it. |
| Host helper | `starforge-host.service` (User=root, Group=starforge, UMask=0022; WorkingDirectory `/var/www/starforge`; RuntimeDirectory `/run/starforge` mode 750) listens on `/run/starforge/host.sock`. After listen the helper chmods the socket to `660` (`srw-rw----`) so the app user can connect — UMask 0022 alone would leave `755` and Modules Update fails with EACCES. Failures return a fixed message; detail goes to `/var/log/starforge/host.log`. After unpack/update the whole install tree is `starforge`-owned (`chown -R`); writable dirs stay that user. |
| Daily catalog check | `starforge-modules-check.timer` |
| Check result | `/var/www/starforge/.starforge/modules-check-result.json`. That directory is inside the app tree `starforge` already owns. Unpack does not ship `.starforge`, so an update leaves the result in place. |
| Postgres (test + production) | Hostname `staforgedb`. SSH `root@85.155.246.241` (agent key). Database `starforge`, role `starforge`. Postgres 17 listens on `85.155.246.241:5432`; `pg_hba` allows the live web server only — do not open 5432 to the public internet. Prefer SSH + `sudo -u postgres psql` on this host for ops; app traffic uses `DATABASE_URL` from the web server env. |)

## Version on the origin

**2026-12-09.** `@seraxes/core` **0.1.27** via `install.sh core-update`. Health: `GET /api/health` `"ok":true` on `127.0.0.1:3000` and `https://starforge.hu/api/health`. Env and `media/` unchanged.

**Why 0.1.26 → 0.1.27 needed a one-time script patch:** Core Update runs the *live* `scripts/lib/install-core.mts`. 0.1.26 still re-chowned `src/`/`scripts/` to root in `.release`, so `modules:generate` died with `EACCES` unlinking admin route shims and the new tree never exchanged. Copy the fixed ownership plan onto the live host (or `chown -R starforge:starforge` the release tree after unpack), then Core Update can finish. 0.1.27+ ships the full-tree `starforge` ownership plan ([2026-12-09-install-tree-starforge-owned](../project-context/docs/decisions/2026-12-09-install-tree-starforge-owned.md)).

Settings → Modules is the update screen. An app admin uses Check now, Install, Update, and Remove there. Those buttons talk to `starforge-host.service`. The daily timer only refreshes the catalog. It does not install a pack.

## Cutting a live core release

A person bumps `package.json` and pushes `main`. CI publishes that `@seraxes/core` version. `stable` is moved to that same commit. Check now on this site then sees the new version. Update downloads it. A push does not bump the version by itself. Accepted: [2026-12-08-core-version-bump-is-manual](../project-context/docs/decisions/2026-12-08-core-version-bump-is-manual.md).
