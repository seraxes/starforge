---
kind: plan
last_verified: 2026-12-14
---
# Social QA fixes — action plan

Fixes from the 2026-12-14 Social test pass. [architecture-current](./architecture-current.md) wins. This file does not move the build queue. Social polish stays Active.

One slice is one chat. The chat ends when that slice’s checks pass. Do not start the next slice in the same chat.

## Already in the working tree (uncommitted)

These landed in the chat that opened this plan. They are not a new slice. Commit only when asked. Do not re-implement them.

| Item | What changed |
| --- | --- |
| Page wizard Next | `WizardShell` shows the leave error instead of snapping back with no message. Email-unverified, draft cap, pages off, and staff-only create stay refused. |
| Marketplace categories | `ensureDefaultMarketplaceCategories` seeds For sale, Services, Vehicles, Housing, Other (by slug, idempotent) on Sell, browse, edit, and admin categories. |
| Share preview | Feed renders a share card (author, time, body, link, check-in) when the viewer may see the target. Hidden targets stay “content isn’t available.” |
| Add friend | Button becomes “Request sent” or “Friends”. People directory reads outgoing pending and accepted friends. Accept / decline refresh the open page. |
| Group list | Create group calls `router.refresh()` so the directory updates without a full reload. Create-form labels use the message pack. |
| Gender | Forms keeps a blank select option that has a label. Profile editor always offers “Prefer not to say” first and does not treat an empty stored value as Female. |
| Adjust dialogs | One upload opens one Adjust dialog. Opening Adjust closes any other frame editor and the member library modal first. Apply and Cancel stay on that image. |
| `/hu` switcher | Social nav shows EN/HU when Localization has at least two enabled locales. Share lines and the group create form use `en.json` / `hu.json`. |

Checks already run on that pass: `npm run lint`, `npm run check:atomic`, and the focused unit tests (`presets.test.ts` blank-option case, Social message parity, friendships, share-links, marketplace category rules).

## Still open

| Topic | Why it is not done |
| --- | --- |
| Page create still blocked | The gate is real (`email_unverified` and the other `decideCreatePageDraft` reasons). The tester now sees the sentence. Changing who may create a page is a product call, not a silent bypass. |
| Stored gender already Female | Profiles saved while the blank option was missing may have `female` in the database. Do not mass-reset. |
| Share card has no photo strip | The card shows text. Target media is a later slice. |
| Friend request from DOto Teszt | No live database in the coding chat. Confirm the row on `/feed/people` after the UI fix. If the row is missing, that is S2. |
| Spontaneous logout | Social does not own the session. One report is not enough to change cookie or Better Auth settings. Contract: [session-cookie-cache-plan](./session-cookie-cache-plan.md). |
| Rest of `/hu` | Most Social chrome is still English string literals. The switcher only helps strings that already go through `t()`. |

## Order

```text
S1 verify the landed fixes
  └─ S2 friend request did not persist
       └─ S3 page-create gate copy
            └─ S4 share card media
                 └─ S5 Social Hungarian chrome (one surface per chat)
                      └─ S6 logout only if it happens again
```

S2, S4, and S6 start only when the verify step says they are still broken. S3 and S5 can start after S1.

Paste this for any slice (replace N):

```
Build only slice SN of docs/project-context/docs/social-qa-fix-plan.md.
Do not start the next slice.
Do not redo the uncommitted fixes listed under “Already in the working tree”.
Add the success-path and failure-path tests named in the slice, and register them in test:unit when they live under src.
Run npm run lint and the checks the slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

## S1 — Verify the landed fixes

Manual pass on a running app. No new product behavior.

1. Pages wizard: enter a name, press Next. Either the wizard advances, or an alert names the refuse reason.
2. Marketplace Sell: the category select lists the five defaults (or the admin’s own tree if those slugs already exist).
3. Share a visible post with a note. The feed shows the note and the original post card. Share a post the viewer cannot see: the note stays, the card says the content is unavailable.
4. Add friend: the control becomes “Request sent” without a full reload, and stays that way after reload. The other account sees the request under Friend requests.
5. Create a group: the new group appears in the list without a full reload.
6. Profile gender: empty value shows “Prefer not to say”, not Female. Saving empty does not write `female`.
7. Upload avatar, then cover: each upload opens one Adjust dialog and closes the previous one. Apply or Cancel changes only that image.
8. With `en` and `hu` both enabled, the Social nav shows the switcher. `/hu/feed` uses Hungarian for nav, share lines, and the group create form.

Done when: each row above is pass or filed as S2–S6. Do not “fix” a pass.

Checks: none beyond the manual pass. If a row fails, stop and name the slice.

## S2 — Friend request did not persist

Start only when S1 step 4 shows “Request sent” (or a silent success) and the addressee’s Friend requests list stays empty after reload.

Read `requestFriendship` / `requestFriendshipNotifying` and the unique pair upsert. Likely refuses already mapped in the action: blocked, banned, already friends, self, friend requests off, pending cap. An unmapped `not_pending` from the upsert re-read is the failure path to cover.

- Success path: a new pending row, requester = actor, addressee = other, and the People page status is `outgoing`.
- Failure path: a second request for the same pending pair stays one row; a blocked pair returns the blocked error and writes nothing.

Do not add a second friendship table. Do not clear blocks for staff.

Checks: `npm run lint`, the friendship unit tests, and a new test file only if the decide function needs a case it does not have.

## S3 — Page-create gate copy

Keep `decideCreatePageDraft`. Put `pageWizardActionError` sentences in `en.json` and `hu.json` and show them from the wizard (the shell already renders `Error.message`).

Do not let an unverified member create a page unless Site Chrome email verification is off **and** an accepted decision says page create follows that flag. Today the code requires `emailVerified === true` regardless of that flag. If the tester’s account is unverified, the fix is verify the email, or a decision — not a bypass.

- Success path: verified member, pages on, under the draft cap → draft id, wizard URL moves to the draft.
- Failure path: unverified member stays on the name step and sees the verify-email sentence in the active locale.

Checks: `npm run lint`, Social message parity, the existing page-draft tests.

## S4 — Share card media

The text card from the landed fix stays. Add the target’s media strip inside `.sf-social-feed-share-card` when `shareVisible` is true, reusing `FeedPostMedia` or the same image path the feed already uses for a normal post. Omit media when the target is hidden.

- Success path: a photo post shared with a note shows the note and the photo.
- Failure path: a hidden target shows no photo and no body.

Public color stays on skin tokens. Do not add a second share renderer.

Checks: `npm run lint`. A pure test only if the visibility boolean is extracted; do not render React in `test:unit` unless a sibling test already does.

## S5 — Social Hungarian chrome

One surface per chat. Move hardcoded English in `packages/module-social/src/public` onto `product:social` keys. Keep `en.json` and `hu.json` in parity (`messages-parity.test.ts`).

Suggested order, each its own chat:

1. Feed cards and composer (pending-review lines, audience leftovers, permalink chrome).
2. People and member header menus.
3. Pages wizard leftovers and page settings.
4. Groups wall / join / about.
5. Stories.

Done for a surface when a `/hu` load of that surface has no new English literals in the changed components. Leave admin `/admin/social` English unless that surface is the slice.

Checks: `npm run lint`, `src/modules/social/messages-parity.test.ts`.

## S6 — Logout, only on a second report

Cookie and cache contract: [session-cookie-cache-plan](./session-cookie-cache-plan.md). One report does not change `useSecureCookies`, `cookieCache`, or `trustedOrigins`.

If it happens again, record the packet in that plan (scheme, host, whether the session cookie disappeared, the three URL env vars, Site Chrome domain, `REDIS_URL`, and whether the `sf_sessions` row is still valid). Auth and session work uses Claude Opus or Claude Fable, high or extra high — not this Social slice.

Social writes that lose the session must keep returning “Sign in to continue.” They must not clear the cookie.
