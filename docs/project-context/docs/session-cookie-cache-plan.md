---
kind: plan
last_verified: 2026-12-14
---
# Session cookie and cache plan

From the 2026-12-14 Social logout trace. [architecture-current](./architecture-current.md) wins. This file does not move the build queue. It does not change `useSecureCookies`, `cookieCache`, or `trustedOrigins`.

One slice is one chat. No slice starts from the single tester report. Auth and session work uses Claude Opus or Claude Fable, high or extra high.

Social context: [social-qa-fix-plan](./social-qa-fix-plan.md) S6.

## Stores

Four session stores, plus two cookies that are not the public session. The signed session cookie is what the browser presents. Postgres is the durable session. The 5-minute cookie is a cache. Redis, when configured, is a mirror.

| Store | Role | Lifetime | Where |
| --- | --- | --- | --- |
| Session token cookie | Signed token the browser sends. Name `better-auth.session_token`, or `__Secure-better-auth.session_token` when Secure is on. | `expiresIn` 7 days. Extended after `updateAge` 1 day. | `src/core/auth/index.ts` `session` |
| `session_data` cookie | Compact cookie cache of the session payload. | `cookieCache.maxAge` 5 minutes. | Same `session.cookieCache` |
| `sf_sessions` | Durable session row. | `expiresAt`, extended on a real refresh. | `src/core/db/schema.ts` `sfSessions` |
| Redis `{prefix}:ba:{token}` | Mirror and rate-limit storage when `REDIS_URL` is set. Sessions stay in Postgres (`storeSessionInDatabase: true`). | TTL until `expiresAt`. | `src/core/auth/secondary-storage.ts` `authSecondaryStorageKey` |

Not this session:

| Cookie | Role |
| --- | --- |
| Consent | `product:consent`. Preferences only. Same Site Chrome domain/path when those are set. Losing it does not sign the member out. |
| `sf-admin.session_token` | Staff backend session. Public sign-out does not have to clear it. |

App data cache, Next route cache, and Media cache are out of this plan.

## Attributes

| Attribute | Standing |
| --- | --- |
| Secure and `__Secure-` prefix | `shouldUseSecureCookies()` in `src/core/security/secure-cookies.ts`. `STARFORGE_SECURE_COOKIES` wins. Else `https://` on `BETTER_AUTH_URL` or `NEXT_PUBLIC_APP_URL`. Else `NODE_ENV=production`. Wired as `advanced.useSecureCookies` and `siteChromeCookieAttributes.secure`. |
| SameSite, HttpOnly, path | `src/core/site-chrome/cookie-attrs.ts`. `lax`, `httpOnly`, path `/` unless Site Chrome sets `cookiePath`. |
| Domain | Empty means host-only. Set only when Site Chrome `cookieDomain` is saved. `applySiteChromeCookieAttributes`. |
| Origins | `appTrustedOrigins()` plus Apple when Sign in with Apple is configured. Loopback twins only when the app URL is loopback. No `*`. |

`PAYLOAD_SECRET`, `BETTER_AUTH_SECRET`, and `SF_PAY_CREDENTIALS_KEY` stay distinct.

## Request path

A Social server action calls `requireSocialMember` in `packages/module-social/src/actions.ts`, which calls `getAppSession` in `src/core/auth/session.ts`. That calls `auth.api.getSession` with the request headers.

Better Auth `getSession` then:

1. Reads the signed session-token cookie.
2. With cookie cache enabled, a missing token returns null. It does not call `deleteSessionCookie` and it does not read Postgres.
3. A present `session_data` cookie younger than 5 minutes can answer without Postgres.
4. After 5 minutes, `getSession` expires `session_data` only and loads the server session. `deleteSessionCookie` runs when that lookup is missing or `expiresAt` is already past.

`requireSocialMember` turns a null user into “Sign in to continue.” Social does not clear cookies.

Origin checks apply to `/api/auth/*`. `auth.api.getSession` from a server action does not use that middleware. A host/origin mismatch aborts the action in Next before the member gate (“Invalid Server Actions request.”).

## What the one report was

One tester was logged out once while using Social. The trace did not find a Starforge bug that deletes a still-valid public session.

The message matches a request that arrived without the signed session cookie. The usual reason is the browser withholding a Secure cookie on a request that was not HTTPS, or a host-only cookie on a different host than the one that set it (apex versus `www`) while Site Chrome domain is empty.

Ruled out for that report:

- Social clearing the cookie.
- The 5-minute cache expiry deleting a live Postgres session.
- Trusted-origin rejection inside `getAppSession`.

## Known gap, not a change yet

`src/core/auth/index.ts` passes `siteChromeCookieAttributes` by reference and says a Site Chrome save updates domain and path without a restart. Better Auth copies those attributes when it builds cookie definitions at process start. A domain or path save updates the shared object. Session `Set-Cookie` keeps the attributes from process start until the process restarts.

Leave that as restart-after-save. A later slice must not expire the existing host-only cookie in the same response that sets a new `Domain`.

Better Auth `findSession`, when Redis returns a value that is not JSON, returns null and does not read Postgres. `getSession` then deletes the session cookie. A Redis miss with `storeSessionInDatabase: true` still falls through to Postgres. Do not change this until a second report shows `REDIS_URL` set and the `sf_sessions` row still valid after the logout.

## If it happens again

Record this before any code. Auth work stays on Claude Opus or Claude Fable, high.

- Page URL: `http` or `https`, and the host (apex, `www`, localhost, `127.0.0.1`).
- Whether the session cookie disappeared, and whether the name had the `__Secure-` prefix.
- `STARFORGE_SECURE_COOKIES`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`, and whether they match that host and scheme.
- Site Chrome cookie domain and path.
- Whether `REDIS_URL` is set.
- Whether the `sf_sessions` row for that member still exists and `expiresAt` is in the future.
- The Better Auth error, if any. “Sign in to continue.” means `getAppSession` returned no user.

## Slices

Start a slice only when the second report matches that row. Each slice keeps Secure cookies on HTTPS, keeps the 5-minute cookie cache, and keeps trusted origins off `*`.

| Id | When | Work |
| --- | --- | --- |
| C1 | Cookie absent, site URL is `https`, the failed request was not HTTPS | Ops note on [production-env-checklist](../../ops/production-env-checklist.md): one public `https` origin, proxy forwards that scheme, no HTTP hop for member actions. No code change that turns Secure off. |
| C2 | Cookie absent, and the host that set it differs from the host of the action (apex / `www`) | Set Site Chrome `cookieDomain` to the parent host the browser will accept, or serve the site on one host. Empty domain stays host-only. No wildcard domain in code. |
| C3 | `REDIS_URL` is set, the member is logged out, and the Postgres session row is still valid | One auth slice. A Redis session value that is missing or not JSON must fall through to Postgres. That path must not call `deleteSessionCookie`. Failure-path test and success-path test, registered in `test:unit`. |
| C4 | An admin changed cookie domain and a restart is not enough | Apply the new domain on the next `Set-Cookie` without `Max-Age=0` on the existing host-only cookie in the same response. |

Checks for C3 or C4: `npm run lint` and the auth unit tests that slice touches.

## Standing

- Secure stays on for HTTPS.
- Cookie cache stays on at 5 minutes. It is not the session.
- Trusted origins stay the app URL, extra `STARFORGE_TRUSTED_ORIGINS`, and loopback twins only for a loopback app URL.
- A Social write with no session keeps returning “Sign in to continue.” and does not clear the cookie.
- The three secrets stay distinct.
