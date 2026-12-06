---
kind: plan
last_verified: 2026-12-06
---
# Browser installer — action plan

Work order for [browser-installer-plan](./browser-installer-plan.md). The terminal installer is already built ([linux-install-build-plan](./linux-install-build-plan.md) I1–I5, [INSTALL.md](../../INSTALL.md)).

One slice per chat. A slice is done when `npm run lint` and the new `test:unit` files pass.

The browser page and the terminal prompts read one field list. Do not paste a second module list into HTML.

## Already done

- `bootstrap.sh` downloads `@seraxes/core` and runs `install.sh`.
- Optional module ids and the locked default pack live in `scripts/lib/install-configure.mts`.
- Postgres may be another host via `DATABASE_URL`. Redis stays on this server.
- Admin chrome to copy: `src/core/admin-theme/themes/starforge-gantry/core-chrome.css`, classes in `sf-ui-design.mdc`.

## Slices

| Slice | What | Done when |
| --- | --- | --- |
| B1 | One field model in `scripts/lib/install-form.mts`. It lists every terminal field: site URL, `DATABASE_URL`, `REDIS_URL`, owner email, owner name, owner password and confirm, GitHub token only when `/etc/starforge/npm-token` is missing, and one checkbox per `INSTALLER_OPTIONAL_MODULE_IDS`. Default pack ids are marked locked. TLS certificate paths are not fields. The terminal prompts and the later HTML both take labels and ids from this module. | A test fails if the checkbox ids differ from `INSTALLER_OPTIONAL_MODULE_IDS`, if a default-pack id is offered as a checkbox, or if a TLS field id is offered. |
| B2 | `sudo bash bootstrap.sh --browser` prints a one-time gate password and listens on `127.0.0.1:3000`. The gate page is the admin shell: `admin-section admin-layouts-full`, one `settings-field`, Save in `page-settings-actions` with `gantry-toolbar-btn-save`. Wrong password gets `admin-inline-error`. The password is not stored. Requests without it do not see the form. | A test fails a request with no gate password and passes one with the password. `npm run lint` passes. |
| B3 | The install form uses that field model and the admin shell. Three cards: site and database, owner, optional modules (`settings-field settings-flag`). Save is bottom-right. Submit validates with the same rules as the terminal (`planWizardSelection`, https URL, password confirm). It does not run install yet. Certificate paths are not on the form. | A test refuses a non-https URL, a dropped default-pack id, and a password mismatch. The same answers the terminal accepts pass. |
| B4 | Submit runs the existing install steps: preflight, unpack `@seraxes/core` if needed, `npm ci` as `starforge`, env file once, `modules:sync`, `db:migrate`, owner signup, build, systemd, nginx. A generated password is shown once with `admin-inline-ok`. Certificate paths come from the hostname’s nginx server block. If that block is absent, or the cert files are not on disk, the install stays unfinished and says the domain is not set up. A second submit does not replace the three secrets or create a second owner. When install finishes, this process stops so `starforge.service` can take port 3000. | Tests cover the unfinished domain stop and the second submit. `npm run lint` passes. |

## Not in these slices

A second module list in the page. A different skin. A public page with no gate password. Installing Node, Redis, nginx, or Postgres. Cloning the git repository. Docker, Caddy, SMTP, or the owner recovery login. Opening the installer when the domain is not live (later upgrade).
