---
kind: reference
last_verified: 2026-12-23
---
# product:social — standing brief (for second opinion)

**Date:** 2026-11-21  
**Purpose:** Self-contained status of Social so another agent (or human) can give a second opinion.  
**Authority:** This file is a briefing. It does **not** change the live queue. [architecture-current](./architecture-current.md) still wins. The build plan is [social-feed-plan](./social-feed-plan.md). Owner map: [src/modules/social/README.md](../../../src/modules/social/README.md).

---

## One-line verdict

**Social’s planned MVP is largely implemented in-tree** (slices 1–22 + admin panels + composer stage), **default-off**, with **unit tests registered**. Media serve A1, A7, and D6 are in tree. Social write rate limits (E1) cover member writes through the shared write gate. Challenge member UI is in tree. Story replies through Chat and story reactions in Social are in tree ([2026-12-23-social-chat-story-replies](./decisions/2026-12-23-social-chat-story-replies.md)). P0 and P1 gap-closure items are in tree. P3 D8, E3, and E5 are in tree. Group and page Report is in tree. Leftover open items stay on the live map: `'form'` `optionalRequires` keep/drop, Watch chip stays out, Challenge premium close after 1.0. Treat Social as an **in-scope advanced pack to finish**, not as production-polish complete.

---

## Queue (read this first)

| Source | What it says |
| --- | --- |
| **Live map** (`architecture-current`) | **Active:** Social gap-closure audit items are in tree ([social-gap-closure-plan](./social-gap-closure-plan.md)). Leftover open items stay: `'form'` `optionalRequires` keep/drop, Watch chip stays out, Challenge premium close after 1.0. Chat slices 1–8 and Notifications are in tree. |
| **Accepted decisions** | Launch scope includes Social; comments/reports stay in Social. [2026-12-23-social-media-access](./decisions/2026-12-23-social-media-access.md) serve law for A1, A7, and D6 is in tree; member albums and photos are friends-only; story pages and story files are friends-only. [2026-12-23-social-1-0-scope](./decisions/2026-12-23-social-1-0-scope.md) is accepted; Challenge member UI and story replies/reactions are in tree. [2026-12-23-social-challenge-1-0](./decisions/2026-12-23-social-challenge-1-0.md) sets the full Challenge member flow for 1.0 and leaves premium close until after 1.0. [2026-12-23-social-search-owner](./decisions/2026-12-23-social-search-owner.md) keeps member search in Social on `/feed`; `product:search` stays `/search` over published pages. [2026-12-23-social-group-page-reports](./decisions/2026-12-23-social-group-page-reports.md) adds group and page report targets; resolve Remove deletes that group or page. |
| **`social-feed-plan.md` header** | May still say parked historically. Plan is the build spec; the live map wins. |
| **Code + pack README** | Slices **1–22** documented as shipped. `defaultEnabled: false`. Full `sf_social_*` schema present. Unit tests live mainly in `packages/module-social/src`. |

**Implication for a second opinion:** The code already exists. Attach refuse is in tree. Media serve A1, A7, and D6 are in tree. Rate limits cover member writes. Staff private-read is in `canViewPost`, including page posts. Chat, Search, and Notifications packs are in the tree. P0 and P1 gap-closure items are in tree. D7 announcement mail recipients are verified: Email Manager rule audience for `product:social/group.announced` (literal To plus `toFromPayload`; Social payload is `groupId`, `postId`, `actorUserId`; no starter rule). Group and page Report is in tree.

---

## Placement and ownership

| Item | Standing |
| --- | --- |
| Pack id | `product:social` |
| Layer | Advanced (`layer: 'advanced'`) |
| Public surface | `/feed…` (not Core; not Hero) |
| Admin | `/admin/social`, `/people`, `/groups`, `/pages`, `/media`, `/reports` |
| Public doors | `@/modules/social/api`, `@/modules/social/api.server` (`social-api`, `social-api-server`) |
| Builtin particle `social` | Footer links — **do not reuse**. Social particles are `social-friends`, `social-groups`, `social-pages`, `social-albums`, `social-stories`, `social-search`, `social-header`, `social-entity-header`, `social-intro`, `social-member-friends`, `social-member-albums` |
| Live video | Part of Social. No `product:stream`. Not a separate pack after Marketplace ([2026-11-26-chat-shop-stream](./decisions/2026-11-26-chat-shop-stream.md)) |
| Money | Payments is **not** a Social dependency; **no Social cart**; no Social charge path yet |
| Mail | Email Manager triggers only (`emitEmailTrigger`); never `getMailer()` |
| Media / forms / profiles / rich-editor | Consumed via owners; bytes stay in Media |
| Maps | Check-in uses Core `MapProvider`; `product:maps` (TacMap) is for events — not a Social require |
| Comments / likes / reports | Owned here; no `product:comments` / `product:reports` |
| Hero extras | `extensions` jsonb on posts/albums/etc. — not new `sf_social_*` columns |

**Hard `requires`:** profiles, media, rich-editor, forms, email-manager.  
**`optionalRequires`:** `form`, `product:subscriptions`, `product:events`, `product:pages`, `product:notifications`, `product:chat` (`src/modules/social/manifest.ts`). Keep-or-drop of `form` is still Open work.

---

## What is shipped (code claims vs plan)

Owner README lists slices **1–22** as done. Summary:

### Core social graph and feed

- Friends: store request / accept / decline / cancel / unfriend / block; one row per unordered pair; dual blockers (`blockedBy` / `blockedByOther`). Member UI: request, accept, decline, cancel, unfriend, block, and unblock. People lists members the viewer blocked so they can clear their own block.
- Posts: audiences `only_me` | `group` | `friends` | `public`; `canViewPost` as sole post read check; permalink + reserved handles.
- Home feed: SQL visibility predicate matched to `canViewPost`, then paginate (parity tests in `feed-query.test.ts`).
- Composer stage (first pass): in-place feed card; instruments photo / link / vote / place / Challenge; one block at a time. Challenge chip is gated by `allowChallenge`. Watch chip stays out. Saves store only sanitized HTML.
- Media binds: ≤10 images or one video, not both; files stay in Media.
- Reactions: catalog `like|love|haha|wow|sad|angry`; unique `(actor, targetType, targetId)`; comments when pack switch on; `canInteract` write gate.
- Comments: two reply levels; author edit/delete; staff hide; cascade on post delete.
- People directory; Following tab; Discover (public only); Watch short-video layout (`/feed/watch`); Saved; tag feeds; Mentions.

### Trust / account

- Reports: store can file a post (optional comment), a story, a member, a group, or a page. Story, member, group, and page rows have null `postId`. Member UI files story, member, group, page, post, and comment reports. A refused member, group, or page report shows the error on that form. Review queue; resolve Hide/Remove/Ban acts on that row’s own target in one transaction. Remove on a group or page report deletes that group or page.
- Social ban via `sf_social_members.bannedAt` (not a Core role).
- Account doors: `exportOwnSocialRecord` / `hideOwnedSocialContent` / `purgeOwnSocialRecord` on `social-api-server`.
- Core retention already lists those door methods (`account-retention-store.ts`).

### Groups, pages, stories, albums, challenges

- Groups: categories `general|team|association`, membership, wall, invite mail, particle.
- Team tools: ranks, Media documents, announcements, Forms `formDefinitionId`.
- Pages: admins, likes, wall, `verifiedAt`, optional `sitePageId`, particle.
- Events calendar tab on group/page when Events is on (`hostModule = product:social` via Events door — no second calendar inside Social).
- Stories: lifetime from pack settings (default 24h), views, sweep expiry on same job. Reply field and reaction row are on the frame. Replies go through Chat; reactions write Social rows. Chat off hides the reply box. Editor slices: [social-story-editor-action-plan](./social-story-editor-action-plan.md). Catalog search and preview are Core `MusicCatalogPort` ([2026-12-21-music-catalog-port](./decisions/2026-12-21-music-catalog-port.md)).
- Albums: member / group / page; Media binds. Group/page create and add pass named `{ userId, groupId }` / `{ userId, pageId }` fields (D1 in tree). Member albums and photos are friends-only.
- Member header particle: `social-header` renders cover, name, follow, and a section menu for the route member. Intro, member friends, and member albums sit in layout particles; the stream stays on `/feed/[handle]`. [social-member-profile-action-plan](./social-member-profile-action-plan.md). M1–H4 in tree. Menu items scroll. They do not open a full-width view.
- Challenges: backend timing rules, multi-invite entitlement `social.challenge.multi`, challenge likes table (not reactions), `social.sweep`. Member create / invite / accept / decline / submit / like / open are in tree. Premium close with subscription linking is after 1.0 ([2026-12-23-social-challenge-1-0](./decisions/2026-12-23-social-challenge-1-0.md)).

### Admin (EasySocial-style pack switches)

- `/admin/social` composer/feed, `/people`, `/groups`, `/pages`, `/media`, `/reports`.
- One `sf_module_settings` document (`product:social`); panel saves merge fields.
- Status **Site lockdown** (`lockdownEnabled`, `allowRegistrationDuringLockdown`, guest public read when lockdown is off) — Social-only; guests redirect to login; bound media uses `effectiveGuestCanReadPublic`.

### Activity door

- `publishActivity` on the Social door (off → no write; errors soft-fail).
- Events and Pages call it through `loadModuleDoor('social-api-server')` after a successful publish (`event.published` / `page.published`). Pack switches default on.

### Packs that used to be “later”

- Chat, Search, and Notifications packs are in the tree. They are not absent and not parked.
- Story replies go through Chat (`optionalRequires` `product:chat`, `loadModuleDoor('chat-api-server')`). Chat off hides the reply box and keeps reactions.
- Comment, reaction, and mention notifications (D3) are in tree. Friend-request mail already called the Notifications door; those writes now do the same when that pack is on. Pack off leaves the Social write saved.
- Search: Social owns member search on `/feed` for people, groups, and post bodies. Results stay on `/feed`. `product:search` stays `/search` over published pages ([2026-12-23-social-search-owner](./decisions/2026-12-23-social-search-owner.md)).
- Gamification `recordAction` stays later.

---

## Schema footprint (`sf_social_*`)

Roughly **30 tables**, including:

friendships, posts, post_media, reactions, comments, members, reports, activities, challenges + entries + challenge_likes, group_categories, groups, group_members, group_ranks, group_documents, pages, page_admins, page_likes, stories, story_views, albums, album_items, follows, saves, post_tags, mentions, poll_votes.

User / media / group / page ids are **plain text** (no cross-pack FKs). Unique keys match the plan’s Uniqueness list.

---

## Tests and gates

- Unit tests are mainly `packages/module-social/src/*.test.ts`. Host-only: `src/modules/social/messages-parity.test.ts`.
- Registered in `package.json` `test:unit`.
- Slice rule: touching manifest / schema / public door → `npm run check:atomic`.
- Default off: routes/particles/sweep do nothing when Social is disabled.

---

## Known gaps and tensions (opinion targets)

These are the main places a second opinion should push back or confirm.

### 1. Live map vs disk — decided

Finish Social polish before Marketplace; Ads stays parked ([2026-11-22-social-built-parked](./decisions/2026-11-22-social-built-parked.md) still says Social-before-Ads — live map wins on queue). Default-off until polish / cutover. Airsoft Nexus includes Social ([2026-11-22-launch-scope](./decisions/2026-11-22-launch-scope.md)).

### 2. Comments / reports — decided

Social owns the comments engine, likes, and reports. No `product:comments` / `product:reports`. Pages/events may opt into Social’s conversation engine when Social is on ([2026-11-22-comments-reports-ownership](./decisions/2026-11-22-comments-reports-ownership.md)). Archive [core-finish-instructions](../../archive/core-finish-instructions.md) rows naming those packs are historical.

### 3. Cross-pack wiring incomplete

| Edge | Status |
| --- | --- |
| Events / Pages → `publishActivity` | **Done** — callers via `loadModuleDoor('social-api-server')` |
| Events host calendar on group/page | Social lists/links via Events door; host fields exist on Events |
| Subscriptions entitlement `social.challenge.multi` | Gate exists. 1.0 leaves premium multi-invite open; subscription linking that closes it is after 1.0 |
| Core retention hide/purge | Doors registered on Core side |
| Media access — attach (refuse wider-audience bind) | In tree (`audience_too_wide` on create / set audience). Photo reuse (D6) is in tree |
| Media access — serve (`/api/media/[id]` honors owning audience) | In tree for A1, A7, and D6. Social off loads unbound and visible public-post files; private binds 404. Thrown gate 404s. Missing door 404s Social-upload contexts only. Held/hidden/page-only files a viewer may read are restricted. Member albums and photos are friends-only. Story pages and story files are friends-only |
| Staff private-read | In `canViewPost`, including page posts. Block and author-hidden still deny |
| Payments charge from Social | Not a Social dependency; no Social cart |
| Notifications / Search / Chat | Packs in the tree. Story replies through Chat and comment/reaction/mention notifications are in tree. Social owns member search on `/feed`; `product:search` stays published pages |

### 4. Product polish leftovers (not new slices, but unfinished UX)

- Composer: Challenge chip is in tree, gated by `allowChallenge`. Watch chip stays out.
- `/feed/requests` is still a stub that redirects to People.
- Manifest `optionalRequires` includes `'form'` (suspicious next to `product:forms` in `requires`).
- Hold-new-posts-for-review uses `pendingReview` + `/admin/social/pending` (Approve / Reject); `staffHidden` stays the hide/restore tool.
- Plan duplicate text on stories slice (cosmetic in the plan file).

### 5. Size vs commercial priority — dependency floor decided

Social is one of the largest packs. Hard `requires` are Profiles, Media, Rich editor, Forms, Email Manager only — Payments and Maps removed ([2026-11-22-social-dependency-floor](./decisions/2026-11-22-social-dependency-floor.md)). Enabling Social is still a platform enable of those base packs, not a light feature flag.

### 6. What Social deliberately does not own

Per plan / README: points/badges, support tickets, chat (own pack, slices 1–8 in tree — [chat-pack-plan](./chat-pack-plan.md), [chat-build-spec](./chat-build-spec.md)), notification bell (Notifications pack in tree), Profiles field schema, Email templates, Payments cart, Maps rooms, Hero airsoft columns. Keep those out of Social. Live video stays in Social; there is no `product:stream`.

---

## Surfaces cheat sheet

| Kind | Paths / ids |
| --- | --- |
| Public | `/feed`, `/feed/people`, `/feed/groups`, `/feed/g/[slug]`, `/feed/pages`, `/feed/p/[slug]`, `/feed/stories`, `/feed/following`, `/feed/discover`, `/feed/watch`, `/feed/saved`, `/feed/tag/[tag]`, `/feed/post/[id]`, `/feed/[handle]`, `/feed/u/[handle]` |
| Nav view `member` | Outline for member URLs only. Page key `feed/[handle]`. Not a public menu link. People and `/feed` stay on `feed` |
| Nav views `group` and `page` | Outlines for `/feed/g/[slug]` and `/feed/p/[slug]`. Page keys `feed/g/[slug]` and `feed/p/[slug]`. Not public menu links. Directories stay on `feed` |
| Nav view `page-wizard` | Outline for `/feed/pages/new` and `/feed/pages/d/…`. Page key `feed/pages/new/[step]`. Not a public menu link. `/feed/pages` and page walls stay off it |
| Admin | `/admin/social` (+ people, groups, pages, media, pending, reports) |
| Particles | `social-friends`, `social-groups`, `social-pages`, `social-albums`, `social-stories`, `social-search`, `social-header`, `social-entity-header`, `social-intro`, `social-member-friends`, `social-member-albums` |
| Job | `social.sweep` (challenges + story expiry) — armed only when Social enabled |
| Mail triggers | `product:social/friend.requested`, `group.invited`, `group.announced`, `challenge.invited`. `group.announced` recipients are the matched Email Manager rule audience (literal To plus `toFromPayload`); Social emits `groupId`, `postId`, `actorUserId` |
| Grants (planned shape) | `social.posts`, `social.reports` at view/edit/manage — plus admin area `admin.social` used in comment staff paths |

---

## Remaining cutover blockers

P0 and P1 from the 2026-12-23 audit are in tree, including C9. P2 A8, E1, E4, C8, C2, C3, C6, C7, B4, C4, E2, and D7 are in tree. P3 D8, E3, E5, and F1 are in tree. D7 recipients: matched Email Manager rule audience for `product:social/group.announced` (literal To plus `toFromPayload`). Social emits `groupId`, `postId`, and `actorUserId`. Those ids are not emails. No starter rule is seeded. Mail failure does not roll back the pin. Group and page Report is in tree. Order: [social-gap-closure-plan](./social-gap-closure-plan.md).

## Open questions (not decided)

1. `'form'` optionalRequires keep/drop (still open on the live map).
2. Admin / manager permission matrices (deferred; do not invent in Social).

---

## File map for reviewers

| Path | Role |
| --- | --- |
| [architecture-current.md](./architecture-current.md) | Live queue (wins) |
| [social-gap-closure-plan.md](./social-gap-closure-plan.md) | 2026-12-23 audit gap close |
| [social-feed-plan.md](./social-feed-plan.md) | Slice build plan (parked header) |
| [platform-module-layers.md](./platform-module-layers.md) | Advanced placement |
| [core-finish-instructions.md](../../archive/core-finish-instructions.md) | `product:comments` / `product:reports` rows |
| [src/modules/social/README.md](../../../src/modules/social/README.md) | Owns / Consumes / Shipped |
| [src/modules/social/manifest.ts](../../../src/modules/social/manifest.ts) | Routes, nav, doors, requires |
| [src/modules/social/schema.ts](../../../src/modules/social/schema.ts) | All `sf_social_*` tables |
| [src/modules/social/api.ts](../../../src/modules/social/api.ts) / [api.server.ts](../../../src/modules/social/api.server.ts) | Public doors |

---

## Explicit non-goals of this brief

- Does not ask another agent to implement anything.
- Does not change the live map or queue.
- Does not declare Social “production ready.”
- Does not start Marketplace, Ads, Chat, Stream, or Notifications (queue lives on the live map). Chat and Notifications packs are already in the tree.
