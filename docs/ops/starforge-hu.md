---
kind: reference
last_verified: 2026-12-08
---
# starforge.hu

Live site: `https://starforge.hu`. Cloudflare fronts it. The origin hostname is `asn-web`. SSH from this workstation is `root@209.38.113.139` (the agent key is already loaded).

| | |
| --- | --- |
| App | `/var/www/starforge` |
| Env | `/etc/starforge/starforge.env` |
| Service | `starforge.service` (user `starforge`, Node on `127.0.0.1:3000`) |
| Host helper | `starforge-host.service` (User=root, Group=starforge, UMask=0022, NoNewPrivileges, ProtectSystem=strict, PrivateTmp; WorkingDirectory `/var/www/starforge`; RuntimeDirectory `/run/starforge` mode 750) listens on `/run/starforge/host.sock`. After listen the helper chmods the socket to `660` (`srw-rw----`) so the app user can connect — UMask 0022 alone would leave `755` and Modules Update fails with EACCES. Failures return a fixed message; detail goes to `/var/log/starforge/host.log`. the install tree is owned by `starforge` after unpack/update (`chown -R`); `media/`, `.starforge/`, `.next/`, `node_modules/`, and `.npm/` stay writable for that user. |
| Daily catalog check | `starforge-modules-check.timer` |
| Check result | `/var/www/starforge/.starforge/modules-check-result.json`. That directory is inside the app tree `starforge` already owns. Unpack does not ship `.starforge`, so an update leaves the result in place. |
| Database backup before this update | `/var/backups/starforge/starforge-pre-0.1.19.dump` |
| Allowlist copy before this update | `/var/backups/starforge/starforge.modules.json.pre-0.1.19` |

## Version on the origin

**2026-12-08.** Replaced `@seraxes/core` **0.1.17** with **0.1.19**, git `a2edb616` (Settings → Modules). Health after restart: `GET /api/health` returned `"ok":true` on `127.0.0.1:3000` and on `https://starforge.hu/api/health`. Env file hash was unchanged. `media/` and `starforge.modules.json` were put back after unpack.

The tree was unpacked from a local `npm run pack:core` tarball (`dist/core-package/starforge-core-0.1.19.tgz`), then `npm ci`, `db:migrate`, and `npm run build` as `starforge`. It was not `install.sh update`. GitHub Packages still had **0.1.18** as the latest published `@seraxes/core`, and that tarball does not contain the Modules manager. A later `install.sh update` would download that older package and replace this tree until **0.1.19** is published.

Settings → Modules is the update screen. An app admin uses Check now, Install, Update, and Remove there. Those buttons talk to `starforge-host.service`. The daily timer only refreshes the catalog. It does not install a pack.

## Cutting a live core release

A person bumps `package.json` and pushes `main`. CI publishes that `@seraxes/core` version. `stable` is moved to that same commit. Check now on this site then sees the new version. Update downloads it. A push does not bump the version by itself. Accepted: [2026-12-08-core-version-bump-is-manual](../project-context/docs/decisions/2026-12-08-core-version-bump-is-manual.md).
