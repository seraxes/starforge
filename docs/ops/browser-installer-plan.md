---
kind: plan
last_verified: 2026-12-06
---
# Browser installer

Plan only. The terminal installer is `bootstrap.sh`. A browser page does not exist yet. Work order: [browser-installer-action-plan](./browser-installer-action-plan.md).

The browser installer and the terminal installer collect the same answers and call the same steps. Neither one keeps its own copy of the module list or the validation rules.

Spec for the terminal flow: [linux-install-plan](./linux-install-plan.md). How to run it today: [INSTALL.md](../../INSTALL.md).

## One option list

`scripts/lib/install-configure.mts` already names the optional modules (`INSTALLER_OPTIONAL_MODULE_IDS`) and refuses to turn off the default pack. The browser form and the terminal prompts both read that list.

| Field | Terminal prompt today | Browser control |
| --- | --- | --- |
| Site URL | `Site URL (https://…)` | Text field. Must be `https://`. |
| Postgres | `DATABASE_URL` | One text field. The host may be this machine or another. Same string the terminal accepts. |
| Redis | `REDIS_URL` | Text field. Redis stays on this server. |
| Owner email | `Owner email` | Text field. |
| Owner name | `Owner name` | Text field. |
| Owner password | Password, then confirm. Blank generates one and prints it once. | Two password fields. Blank still generates one. Shown once on the result page. Never written to the env file. |
| Optional modules | One `[y/N]` line per id | One checkbox per id, same ids, same default off unless it was already on. |
| GitHub token | Asked only when `/etc/starforge/npm-token` is missing. Stored in that file, mode 600. | Same. Not a field in `starforge.env`. |

Default pack, always on, not a checkbox: Core, Media, Forms, Pages, Email Manager, the rich editor, Consent.

Optional ids, in the order the terminal asks: Ads, Audit, Documents, Events, Lexical, Maps, Marketplace, Onboarding, Payments, Profiles, PWA, Redirects, Search, Social, Subscriptions, notice bar.

Submit runs the same sequence as `install.sh`: preflight, unpack `@seraxes/core` if it is not already there, `npm ci` as `starforge`, write the env file once, wizard, `modules:sync`, `db:migrate`, owner signup, build, systemd, nginx. A second submit does not replace the three secrets and does not create a second owner.

## Look

The page uses the Starforge admin chrome. It is not a separate installer skin.

Copy the settings shell from Layouts / Page Settings / Events, as in `sf-ui-design.mdc`. Styles come from `src/core/admin-theme/themes/starforge-gantry/core-chrome.css` (`--sf-admin-*`).

- Page: `admin-section admin-layouts-full`, `h2`, `lede admin-lede`
- Cards: `admin-settings-mosaic`, `page-settings-panel`, `page-settings-panel-head`, `page-settings-panel-body`
- Fields: `settings-field`. Checkboxes for optional modules use the same flag row as admin settings (`settings-field settings-flag`)
- One card for the site and database, one for the owner, one for optional modules
- Save sits bottom-right of the page: `page-settings-actions` and `gantry-toolbar-btn-save`
- Errors and the saved password use `admin-inline-error` and `admin-inline-ok`

The gate password page is the same shell with one password field and the same Save button. Do not invent a smaller input size or a second button style.

## How the page is reached

You still start it from the terminal, once:

```bash
sudo bash bootstrap.sh --browser
```

That prints a one-time gate password, then listens on `127.0.0.1:3000`. Node, Postgres, Redis, the nginx site, and the domain are already in place. nginx already proxies `https://your.domain/` to that address. Open that URL and enter the gate password. The page is not public without that password. Opening this page when the domain is not live is a later upgrade.

When the install finishes, the process stops and `starforge.service` takes port 3000. The gate password is not stored.

Certificate paths are not fields. After the site URL is known, the run reads the nginx config for that hostname and uses its `ssl_certificate` and `ssl_certificate_key` paths. If no server block matches, or those files are not on disk, the page says the domain is not set up and the install is not finished, the same as the terminal.

## What this slice does not do

A second copy of the module list in HTML. A separate installer skin. A public install page with no gate password. Installing Node, Redis, nginx, or Postgres. Opening Postgres to the internet. Cloning the git repository.
