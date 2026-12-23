# Install Starforge

One file. A terminal on the server. No git clone.

The server must already have:

- Node.js `^22.23.4` or `>=24.22.1` (newer releases in that range are fine)
- Redis 7 or newer, listening on `127.0.0.1` only
- nginx 1.18 or newer, running, with a site for this domain already proxying to `127.0.0.1:3000`
- The domain live on HTTPS
- About 2 GB of free RAM
- Postgres 16 or newer, reachable from this machine. It can be on this server or on another host. This script does not install Postgres.

Video upload needs `ffmpeg` and `ffprobe` on the `starforge` service user `PATH`, or `FFMPEG_PATH` in the install-dir `.env`. The installer does not install ffmpeg, and `npm install` does not download it. Missing ffmpeg does not stop the install. Image upload still works. Media → Settings reports ready or missing.

This version does not start on a server whose domain is not live. That is a later upgrade.

## Before you run it

1. Copy `bootstrap.sh` into the empty directory where the site should live. `bootstrap.sh` refuses the current directory unless it contains only `bootstrap.sh`, and it also refuses `/`, a home directory, and a mount point, before it downloads or changes ownership.
2. Create a Linux user named `starforge` with no login shell.
3. Put a read-only GitHub token that can read packages (`read:packages`) in `/etc/starforge/npm-token` and set the file mode to `600`. Do not put it in the command line. If that file is already there, the script does not ask for the token.

## Run

```bash
cd /path/where/the/site/should/live
sudo bash bootstrap.sh
```

The script downloads `@seraxes/core` and then asks questions in this same terminal. `sudo bash bootstrap.sh --browser` prints a gate password and listens on `127.0.0.1:3000`. Open `https://your.domain` — nginx is already sending that domain to port 3000. Save runs the same install steps; when finished the browser process stops so `starforge.service` can take port 3000.

## What it asks

| Prompt | What to type |
| --- | --- |
| Site URL | `https://your.domain` |
| `DATABASE_URL` | The Postgres connection string, including the server. Example: `postgresql://starforge:password@10.0.0.5:5432/starforge` |
| `REDIS_URL` | Usually `redis://127.0.0.1:6379` |
| App admin email | The first app admin. Written to `STARFORGE_ADMIN_EMAILS`; signup promotes that email to `role=admin`. |
| App admin name | Display name for that account. |
| App admin password | Typed twice. Leave blank and the script generates one and prints it once. It is not saved in the env file. |
| Optional modules | One line per module, `[y/N]` or `[Y/n]`. Press Enter to keep the shown default. `y` installs it. `n` leaves it out. |
| GitHub token | Asked only when `/etc/starforge/npm-token` is missing. |

Postgres is that `DATABASE_URL` line. There is no separate host, user, and password prompt. The database must already exist. A host other than `127.0.0.1` or `localhost` is another machine, and it must be reachable only on a private network.

These stay installed either way: Core, Media, Forms, Pages, Email, the rich editor, and Consent. The questions only cover the optional modules: Ads, Audit, Documents, Events, Lexical, Maps, Marketplace, Onboarding, Payments, Profiles, PWA, Redirects, Search, Social, Subscriptions, and notice bar.

After the site URL is known, the script reads the nginx config for that hostname and uses the `ssl_certificate` and `ssl_certificate_key` paths already in that server block. It does not ask for those paths. If no server block matches the hostname, or those files are not on disk, the script stops and says the domain is not set up. The install is not finished. Fix the nginx site and run `sudo bash bootstrap.sh` again. It will not replace the secrets it already wrote.

## Update

From the same directory, after the first install:

```bash
sudo bash install.sh update
```

That downloads a new core package first. If the download fails, the running site stays up. The env file and `media/` are left alone.

## Reset the first app admin

From the install directory, after the first install:

```bash
sudo bash install.sh reset-admin
```

That sets a new password for the first address in `STARFORGE_ADMIN_EMAILS`. The account must already exist. The password is printed once when you do not supply `SF_INSTALL_OWNER_PASSWORD`. It is not saved in the env file.

## Where the files go

| Path | What |
| --- | --- |
| The directory you started in | The app |
| `media/` in that directory | Uploads |
| `.env` in the install directory | Site URL, database URL, Redis URL, secrets, app admin email. Backup copies: `.env.bak` and `.env.bak.prev`. A missing file is copied once from `/etc/starforge/starforge.env` if that legacy file is still there. |
| `/etc/starforge/npm-token` | Read-only GitHub packages token, root-only |
| `starforge.service` | systemd unit. Node listens on `127.0.0.1:3000`. nginx is the public door. |
