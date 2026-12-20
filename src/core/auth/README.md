# Starforge core — auth

Product auth / sessions for **app users** (Better Auth + Drizzle + Postgres `public`).

| Concern | Where |
| --- | --- |
| App register / login / logout / session | This module · `/login` · `/register` · `/api/auth/*` · `/api/me` |
| App roles + user admin | `sf_users.role` · `/admin/users` (admins only) |
| CMS access toggle | `sf_users.cms_access` · Users table switch · provisions Payload stub |
| Payload `/admin` auth | Better Auth cookie via `starforgeCoreSessionStrategy` (one login) |

Do **not** route high-QPS app login/session traffic through Payload Local API. Payload user rows are **CMS stubs** linked by `coreUserId` — not the product user store. Ordinary members are never bulk-synced into Payload.

**One login only.** Sign in at `/login`. With `cms_access`, open `/admin` already authenticated — no Payload email/password form.

## Tables (`public`)

- `sf_users` — app user profile (`role`, `cms_access`, `banned`, retention clock, …)
- `sf_sessions` — cookie sessions (+ `impersonated_by` for Better Auth admin plugin)
- `sf_accounts` — auth providers (email/password hash lives here on the `credential` provider)
- `sf_verifications` — one-time tokens (unused until email flows land)

## Account retention clock

Member “Delete my account” **hides** the row (`hidden_at` + `purge_eligible_at`) instead of calling `deleteUser`. Wait days come from Core `sf_site_settings.account_retention_days` (default 365). Related pack rows stay. Public pages treat the account as absent (`isAccountPubliclyAbsent`). Sign-in during the wait offers restore (`/account/restore`), which clears the clock. App admins can restore, set a legal hold, or approve final delete after `purge_eligible_at` when no hold is set. Final delete calls each pack’s purge door via `loadModuleDoor` (including Social `purgeOwnSocialRecord`, Events `purgeOwnEventsRecord`, Subscriptions `purgeOwnSubscriptionsRecord`, Onboarding `purgeOwnOnboardingRecord`, Documents `purgeOwnDocumentsRecord`, and Ads `purgeOwnAdsRecord`), then removes the auth user.

Staff accounts (`role=admin` or `role=developer`) cannot be hidden or finally deleted by the member flow or by the same user. Only a different app admin may act on them. Owner/developer delete-protection matrix is not shipped yet.

**After pulling this branch, always run** `npm run db:core:push` so Postgres gains `sf_users.cms_access` (and any earlier admin columns). Without that push, admin pages fail on missing columns.

## Roles + CMS access

| Flag / role | Meaning |
| --- | --- |
| `developer` | Fullest staff — full backend + Environment / script fields; **cms_access on by default**. Only a developer may assign this role. |
| `admin` | Global app admin — full backend except Environment; **cms_access on by default** |
| `member` | Default product user |
| `cms_access` | May open Payload `/admin` via the Better Auth session (toggle on Users) |

Owner is not a DB role. The first address on `STARFORGE_DEVELOPER_ADMIN_EMAILS` is the owner and bootstraps to `role=developer`. Users shows that flag read-only.

### Bootstrap an admin or developer

1. **Seed:** `npm run seed` creates `admin@starforge.local` / `starforge-admin` with role `admin` + `cms_access`. Sign in once at `/login`, then open `/admin`.
2. **Env promote:** set `STARFORGE_ADMIN_EMAILS=you@example.com` for `admin`, or `STARFORGE_DEVELOPER_ADMIN_EMAILS=you@example.com` for `developer` (developer list wins when both match). Restart `npm run dev`, reload while signed in.

Members visiting `/admin/users` are redirected to `/?notice=admins-only`.

### CMS access

`sf_users.cms_access` lets that user edit pages and open draft preview. Toggle it under `/admin/users`. `/cms` redirects to `/admin`. There is no second password.

## Local forms

Register / login / logout use **Next.js server actions** so session cookies are set via the `nextCookies` plugin. Prefer `http://localhost:3000`.

## Recovery / passwordless / 2FA

Public routes (Better Auth + Mailer — see SF-17 / PR #64):

- `/forgot-password`, `/reset-password?token=…`
- `/forgot-username` (sign-in email reminder)
- `/login` — Password / Magic link / Email code tabs + stay signed in; `?mode=magic|otp|password`
- `/two-factor` — TOTP or recovery code after password when 2FA is on
- `/account/security` — enable/disable TOTP, recovery codes

Welcome/home embeds a login panel + short note (not in branded hero). Layout particle **Login / Welcome** (`login`) can place the same panel in Main.

## Deferred

- Optional later: richer Payload logout → core sign-out in site chrome (home panel already offers Sign out).

## Env

- `BETTER_AUTH_SECRET` — long random string (required)
- `BETTER_AUTH_URL` / `NEXT_PUBLIC_APP_URL` — `http://localhost:3000` locally; production `https://…` origin feeds `trustedOrigins`
- `STARFORGE_TRUSTED_ORIGINS` — optional comma-separated extra origins (Environment catalog); same allowlist as Payload `csrf`
- `REDIS_URL` — when set, Better Auth uses Redis `secondaryStorage` + `rateLimit.storage: 'secondary-storage'` (`{prefix}:ba:*`); sessions stay in Postgres
- `STARFORGE_ADMIN_EMAILS` — optional comma-separated emails auto-promoted to `admin` + CMS access
- `STARFORGE_DEVELOPER_ADMIN_EMAILS` — developer emails. Auto-promotes to `role=developer` + CMS access (wins over admin-only list). Also an env-gate allowlist beside `role=developer`. An administrator is full backend but not the environment file. The owner is a developer: the first address on this list; later addresses are developers only. The Users screen shows the owner flag and does not edit it.
