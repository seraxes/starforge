---
kind: plan
last_verified: 2026-11-29
---
# Hardening action plan

Remaining launch hardening after [launch-fix-plan](./launch-fix-plan.md) L1–L8. [architecture-current](./architecture-current.md) wins. This file does not move the build queue.

Social polish stays Active. Marketplace cutover stays next. One slice is one chat. The chat ends when that slice’s checks pass.

Checked against the tree on 2026-11-29. Counts below are from that pass. CI still has to run `lint`, `test:unit`, and `check:docs`; this pass did not install dependencies or run them.

## Already standing

These stay as recorded. Later slices do not reopen them.

| Topic | Standing |
| --- | --- |
| Launch set | [2026-11-22-launch-scope](./decisions/2026-11-22-launch-scope.md). Airsoft Nexus enables every in-tree pack. Lexical may stay off. Packs not in the tree stay absent. |
| Email verification | Site Chrome flag, code default off (`src/core/auth/email-verification-policy.ts`). [production-env-checklist](../../ops/production-env-checklist.md) turns it on for Airsoft Nexus production. |
| Password minimum | Stays 8 (`minPasswordLength` in the same policy file). |
| Staff 2FA | Optional member TOTP is already shipped (`sf_users.two_factor_enabled`, `/account/security`). A staff-only requirement waits until the owner asks for that code change. |
| Lexical and `PAYLOAD_SECRET` | `product:lexical-editor` stays optional. `@payloadcms/richtext-lexical` stays for that pack. `PAYLOAD_SECRET` stays a required site-wide secret, separate from `BETTER_AUTH_SECRET` and `SF_PAY_CREDENTIALS_KEY`. |
| Restore drill | [backup-restore](../../ops/backup-restore.md) records a local pass on 2026-11-28 (134 `sf_*` tables, health ok). Production backup schedule and offsite target stay open in that runbook. |
| Fleet | Parked. Onboarding keeps station, home-run, and Clearquote fields. `listStationsWhileFleetAbsent()` stays empty. No Fleet scaffold in this plan. |
| CSP nonces | Production drops `'unsafe-eval'`. `'unsafe-inline'` stays. `dangerouslySetInnerHTML` stays the existing open-work row (11 call sites). |

## Confirmed gaps

| Id | Gap | Evidence on 2026-11-29 |
| --- | --- | --- |
| H9 | No table CHECKs, no `schemaVersion` | 134 `pgTable` declarations, 65 `jsonb` columns, no `CHECK (` in schema or SQL. Partial unique indexes were not re-counted. |
| H10 | Races covered in unit tests only | Last seat, single-use coupon, and order idempotency have unit tests (launch-fix L4). No `test:db` script. CI `migrate` already has Postgres 16. |
| H7 | No dependency update bot, no `npm audit` in CI | `.github/workflows/ci.yml` has no audit step. No Dependabot or Renovate file. |
| H3 | Signing webhook is not a verified route | Documents has no `apiRoutes` and no HMAC check under `src/core/signatures`. `applyDocumentSignatureWebhook` still takes a caller-supplied `authorized` flag. Pack `defaultEnabled: false`. |
| H6 | Account export / hide / purge is Social-only | Social registers every `sf_social_*` table. No matching registry tests for Onboarding, Documents, Marketplace, or Ads. `sf-security.mdc` is in tree (S1). |
| H12 | Thin error and loading surfaces | `src/app/global-error.tsx` and one locale `error.tsx`. No `loading.tsx`. |
| H13 | Message files on 11 of 23 packs | Both locales: Social, Profiles, Marketplace, Maps, Payments, Pages, Media, Consent, Events, Forms, Email Manager. Missing: Onboarding, Subscriptions, Documents, Ads, Audit, Rich editor, Form particle, Notice bar, Lexical, PWA, Search, Redirects. No `verify:i18n-parity` script. |
| H14 | One Playwright spec | `e2e/smoke.spec.ts` only. No axe step. |
| H8 | No error-tracking dependency | Eight runbooks under `docs/ops/`. No monitoring package. Vendor stays unset until the owner names one. |
| H16 | Hardening plan was not in the repo | This file. `npm run check:docs` checks frontmatter under `docs/project-context/docs` and `docs/ops`, and relative links in the live map, `AGENTS.md`, and `.cursor/rules`. A repo-wide link count is not that script. |

## Readiness

Cutover follows the launch-scope decision. `defaultEnabled: false` in a manifest is the repo default, not an archive.

| Set | Packs | Cutover | Hardening still open |
| --- | --- | --- | --- |
| On for Airsoft Nexus | Media, Forms, Rich editor, Email Manager, Payments, Profiles, Maps, Events, Subscriptions, Social, Marketplace, Pages, Consent, Redirects, Search, PWA, Notice bar, Audit, Form particle, Ads, Onboarding, Documents | Enable the in-tree pack. Further Ads slices stay parked. | Money and seat constraints (S2). Account registries, Marketplace first (S5). Message files, member chrome first (S7). |
| Optional off | Lexical editor | Stays off | Package and `PAYLOAD_SECRET` stay. |
| Documents signing | Documents | Pack stays off until S4 is green | HMAC on the Core signature port, then a webhook route. |
| Not in the tree | Fleet, Scan, Chat, Shop, Notifications, durable campaigns, organizations, support | Absent | No scaffold. |

## Order

| Slice | Work | Chat |
| --- | --- | --- |
| S1 | `sf-security.mdc` for laws the code already follows | Done |
| S2a | Payments CHECK constraints, `test:db`, CI migrate job | Next |
| S2b | Events seat and Subscriptions CHECK constraints | After S2a |
| S3 | Dependabot and `npm audit` on CI | After S2b |
| S4 | Documents webhook HMAC, before that pack is enabled | After S3 |
| S5 | Marketplace account export / hide / purge only | After S4 |
| S6 | Locale and admin `loading.tsx`, axe on the smoke spec | After S5 |
| S7 | Subscriptions message files only | After S6 |

Later packs for S5 and S7 are new chats. Copy that prompt and change only the pack name.

## Which agent

Use **Agent** mode. Leave Plan, Ask, and Multitask unused. Open a **new chat** for each prompt. Paste that prompt only.

Use **Composer 2.5**. It stops when the named checks pass. A high-reasoning model on this tree keeps reading and stalls. Redo S4 in a fresh Grok 4.7 chat only if Composer’s HMAC verify is wrong.

`check:docs` allows 15360 bytes of `alwaysApply: true` rules, and that budget is full. Do not add another always-on rule. Do not lengthen `sf-security.mdc`.

## Prompts

### S2a — Composer 2.5

```
Build only slice S2a of docs/project-context/docs/hardening-action-plan.md.
This chat is Payments only. Do not start S2b or any later slice.
Do not add a CHECK to Events, Subscriptions, or any other pack.
Do not add schemaVersion unless a Payments reader already branches on a version.
Read src/modules/payments/schema.ts, the coupon and order rule files, and .github/workflows/ci.yml (migrate job) before editing.
Add CHECK constraints only for invariants those rule functions already enforce, in a Payments-owned migration. No DROP. No cross-pack schema import.
Add npm run test:db. Cover one success and one failure for a single-use coupon and for one paid order per idempotency key. Two overlapping winners leave one winner.
Register test:db on the existing CI migrate job (Postgres 16 is already there). Do not add a second database service.
Wire the new script in package.json. Register any src test in test:unit.
Run npm run lint, npm run test:unit, npm run check:migrations, npm run check:atomic, and npm run test:db.
Stop if a check fails. Do not weaken a check to pass it.
Stop when those checks pass. Do not open another pack.
```

### S2b — Composer 2.5

```
Build only slice S2b of docs/project-context/docs/hardening-action-plan.md.
S2a has already added test:db and the Payments constraints. This chat is Events last-seat and Subscriptions lifecycle only.
Do not edit Payments. Do not start S3.
Read src/modules/events/schema.ts, src/modules/events/registrations.ts, src/modules/subscriptions/schema.ts, and the subscription lifecycle rules before editing.
Add CHECK constraints only for invariants that code already enforces, in that pack’s own migration. No DROP. No cross-pack schema import.
Extend test:db with one success and one failure for the last event seat. Two overlapping registrations leave one winner.
Run npm run lint, npm run test:unit, npm run check:migrations, npm run check:atomic, and npm run test:db.
Stop if a check fails. Do not weaken a check to pass it.
Stop when those checks pass.
```

### S3 — Composer 2.5

```
Build only slice S3 of docs/project-context/docs/hardening-action-plan.md.
Do not start S4.
Add .github/dependabot.yml for npm, weekly.
Add npm audit --audit-level=high to .github/workflows/ci.yml.
Leave @payloadcms/richtext-lexical and PAYLOAD_SECRET in place.
If high or critical findings exist, fix or pin them in this slice and name the reason next to the pin.
A green audit that ignores every advisory is a failed slice.
Run npm run lint and npm audit --audit-level=high.
Stop if a check fails. Do not weaken a check to pass it.
Stop when those checks pass.
```

### S4 — Composer 2.5

```
Build only slice S4 of docs/project-context/docs/hardening-action-plan.md.
Do not start S5. Do not set product:documents defaultEnabled to true.
Read src/core/signatures and src/modules/documents/signing.ts plus api.server.ts before editing.
Verify the provider HMAC inside src/core/signatures (DocuSign adapter).
Mount one webhook route that verifies first and only then calls applyDocumentSignatureWebhook.
A request body must not be able to set authorized: true.
In-process send and bind still go through the pack door after the caller’s ACL check.
Tests: a valid signature applies once and a replay keeps a single receipt; a bad signature writes nothing.
Register src tests in test:unit.
Run npm run lint, npm run test:unit, and npm run check:atomic.
Stop if a check fails. Do not weaken a check to pass it.
Stop when those checks pass.
```

### S5 — Composer 2.5 (Marketplace only)

```
Build only the Marketplace part of slice S5 in docs/project-context/docs/hardening-action-plan.md.
This chat is product:marketplace only. Do not edit Payments, Profiles, Events, Subscriptions, Onboarding, Documents, or Ads.
Read src/modules/social/account.ts and the Social export/hide/purge doors. Copy that pattern onto Marketplace’s public door.
Hide keeps rows. Purge runs only when Core retention asks. Staff accounts stay refused on the member hide path.
The registry lists every sf_marketplace_* table.
Tests: export returns that user’s rows; hide keeps rows; purge removes them; a Social table is untouched.
Register src tests in test:unit.
Run npm run lint, npm run test:unit, and npm run check:atomic.
Stop if a check fails. Do not weaken a check to pass it.
Stop when those checks pass. The next pack is a new chat.
```

### S6 — Composer 2.5

```
Build only slice S6 of docs/project-context/docs/hardening-action-plan.md.
Do not start S7. Do not add a loading.tsx per route.
Add loading.tsx only for the public locale segment and the admin segment that already have error surfaces.
Add an axe pass to e2e/smoke.spec.ts on the page that spec already opens.
Do not add register, pay, ticket, or check-in specs in this chat.
Run npm run lint and npm run test:unit.
If the app is already running, run npm run test:e2e. If it is not running, say so and stop after unit and lint are green.
Stop if a check fails. Do not weaken a check to pass it.
```

### S7 — Composer 2.5 (Subscriptions only)

```
Build only the Subscriptions part of slice S7 in docs/project-context/docs/hardening-action-plan.md.
This chat is product:subscriptions only. Do not edit other packs’ message files.
Add messages/en.json and messages/hu.json, or move leftover chrome into files that already exist.
Keys match in both files. Editor-typed copy stays on data/content-locales/{locale}/ and LocaleInput.
If no script yet fails when a key is only in one file, add verify:i18n-parity for this pack’s two files.
A native speaker reviews Hungarian later. Land the keys and a faithful Hungarian pass.
Run npm run lint and npm run test:unit.
Stop if a check fails. Do not weaken a check to pass it.
Stop when those checks pass. The next pack is a new chat.
```

## S1 — Docs and security rule

Done. `.cursor/rules/sf-security.mdc` is always on. Authz fail-closed stays in the atomic guardrails because the always-on rule budget is full (15360 bytes). Do not lengthen `sf-security.mdc`.

The rule records media audience, the production seed refusal, distinct secrets, proxy hops, and Core `RateLimiter` for new member writes. It does not add staff 2FA, change the password minimum, or turn email verification on in code.

Checks: `npm run lint`, `npm run check:docs`.

## S2 — Money and seat constraints

Split across S2a (Payments, `test:db`, CI) and S2b (Events seats, Subscriptions). Use the prompts above. One chat does not do both.

Read the owning schema and the rule functions that already reject bad rows. Add `CHECK` only for an invariant that code already enforces, on that pack’s own tables. First tables: Payments orders and coupons, Events registration capacity, Subscriptions lifecycle. Owner-module `ADD COLUMN` / `ADD CONSTRAINT` migrations only. No `DROP`, no cross-pack schema imports.

`schemaVersion` goes inside a jsonb document only when a reader already branches on a version. Leave the other jsonb columns as they are.

Add `test:db` and run it from the existing CI `migrate` job (Postgres 16 is already there). Cover one success and one failure for: last event seat, single-use coupon, and one paid order per idempotency key. Two overlapping winners must leave one winner.

Checks: `npm run lint`, `npm run test:unit`, `npm run check:migrations`, `npm run check:atomic`, `npm run test:db` on the migrate job.

## S3 — Supply chain

Add `.github/dependabot.yml` for npm, weekly. Add `npm audit --audit-level=high` to CI. If high or critical findings exist, fix or pin them in this slice and name the reason next to the pin. A green audit by ignoring every advisory is a failed slice.

Leave `@payloadcms/richtext-lexical` and `PAYLOAD_SECRET` in place.

Checks: `npm run lint`, `npm audit --audit-level=high`.

## S4 — Documents signing route

Do this before any site sets Documents on. Until it is green, the pack stays `defaultEnabled: false`.

Verify the provider HMAC inside `src/core/signatures` (DocuSign adapter). Mount one webhook route that calls that verify step and only then `applyDocumentSignatureWebhook`. A request body must not be able to set `authorized: true`. In-process send and bind still go through the pack door after the caller’s ACL check.

Tests: valid signature applies once (replay keeps a single receipt); bad signature writes nothing.

Checks: `npm run lint`, `npm run test:unit`, `npm run check:atomic`.

## S5 — Account registries

Copy Social’s export / hide / purge doors. One pack per chat. Order: Marketplace, then Payments, Profiles, Events, Subscriptions, then Onboarding, Documents, Ads. Hide keeps rows. Purge runs only when Core retention asks. Staff accounts stay refused on the member hide path. Each pack’s registry lists every `sf_<pack>_*` table it owns.

Tests: export returns that user’s rows; hide keeps rows; purge removes them; a second pack’s tables are untouched.

Checks: `npm run lint`, `npm run test:unit`, `npm run check:atomic` when the public door changes.

## S6 — Loading and axe

Add `loading.tsx` for the public locale segment and the admin segment that already have error surfaces. Launch-fix L5 left per-route loading files out; this slice adds those two segments only.

Add an axe pass to `e2e/smoke.spec.ts` on the page that spec already opens. New specs for register, pay, ticket, and check-in are later chats, one spec each, after this smoke axe is green.

Checks: `npm run lint`, `npm run test:unit`. Playwright when the app is running (`npm run test:e2e`).

## S7 — Remaining message files

One pack per chat. Add `messages/en.json` and `messages/hu.json`, or move leftover chrome into files that already exist. Keys match in both files. Editor-typed copy stays on `data/content-locales/{locale}/` and `LocaleInput`.

Order: Subscriptions, Rich editor, Search, Redirects, PWA, Notice bar, Audit, Form particle, then Onboarding, Documents, Ads. Lexical stays off and waits.

A test fails when a key is only in one file. Add `verify:i18n-parity` in the first of these chats if no script covers both files yet.

Checks: `npm run lint`, `npm run test:unit`.

## Done when

S2a through S4 are green before Airsoft Nexus cutover turns Payments, Events, and Documents on. S1 is already green. S5 through S7 follow the build queue (Marketplace before Onboarding). Fleet stays parked. The launch set on the live map is unchanged.
