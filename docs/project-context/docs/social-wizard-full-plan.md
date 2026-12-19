---
kind: plan
last_verified: 2026-12-19
---
# Social wizard — full plan for review

This is the complete Social page-wizard and group-wizard plan as of 2026-12-19. It is written so a reviewer can read it without the planning chat.

Working plan used for slices: [social-page-group-wizard-plan](./social-page-group-wizard-plan.md).  
Live map: [architecture-current](./architecture-current.md). The live map wins if this file disagrees with it.  
Owner README: `src/modules/social/README.md`.  
Accepted page-wizard law: [2026-12-10-social-page-wizard](./decisions/2026-12-10-social-page-wizard.md).  
Page wizard outline: [2026-12-15-social-page-wizard-layout-view](./decisions/2026-12-15-social-page-wizard-layout-view.md).

This work is **plan only**. No wizard code from this plan is in tree yet. It does **not** move the ASN 1.0 queue. The live map still says page-wizard polish stays out of the Active must-have close.

One slice is one chat. Staff Edit stays under `/admin`. Public URLs stay `/feed/p/` and `/feed/g/`. No spaces table. CMS Pages stay optional via `sitePageId`. Ranks do not write Core ACL. App admin / `admin.social` edit stay additive on ownership-gated actions.

## Review brief

Please review for:

1. Missing product behavior versus the requested steps below.
2. Logical errors against current Social code.
3. Authz holes, especially staff bypass, group moderators, and held posts.
4. Slice order that would ship a half-legal state.
5. Schema or boundary choices that should be decided before coding.

Do not treat this file as accepted architecture. Decisions still need a decision file, the live map, and the owner README in the slice that needs them.

## Original request

**Page wizard**

0. Choose type / category  
1. Name\*, description  
2. Email\*, telephone, website, WhatsApp, TikTok, Instagram  
3. Avatar, cover image  

**Group wizard**

0. Choose type / category  
1. Name\*, description  
2. Cover image  
3. Moderation type: not moderated, moderated, only admins can post  
4. If team: set ranks. Default ranks: Founder, Co-founder, Officer, Veteran, Member, Recruit, Honorary member. Max 10 ranks. Team ACL checkmarks: can change owner, can set a rank with checkmarks on all existing ranks, can recruit, can post announcement, can set sticky, can moderate group, can create albums and group assets.

Later owner choices changed two of those ACL items: transfer stays owner-only, and Remove member is its own flag. See Accepted choices.

## Current product (tree)

### Page wizard — already shipped, slices 1–7

| Item | Standing |
| --- | --- |
| Engine | `packages/module-social/src/wizard/`. Step shape `{ id, title, schema, component, optional, autoAdvance, onLeave }`. Shared Zod. Status `untouched\|valid\|invalid\|skipped`. Back always. Forward only to `furthestValid + 1`. |
| Slides today | category (auto-advance) → name (creates draft) → description (optional, 160, skippable) → photos (avatar + cover) → review (publish). |
| Routes | `/feed/pages/new`, `/feed/pages/new/[step]`, `/feed/pages/d/[id]`, `/feed/pages/d/[id]/[step]`. |
| Outline | Nav view `page-wizard`. Full-screen layer. Desktop: step left, live header right. Mobile: compact preview. |
| Persist | Session key `sf-social-page-wizard:`. Shell hrefs are page-only. |
| Draft | `sf_social_pages.status` `draft\|active`. Draft slug = id. Name leave creates the draft. Publish flips to active, writes the 7×24h ledger, copies category default tabs. |
| Caps | Drafts per user default 5. Publishes per rolling 7 days default 3. Verified email required. Staff do not skip caps. |
| Categories | Seven platform types in `page-categories.ts`: community, team, venue, brand, organizer, media, project. Not group categories. |
| Fields | name, description, avatar, cover, category. **No** email, telephone, website, WhatsApp, TikTok, Instagram. |
| About | Description + owner settings (description + avatar). Handle claim after publish. About is readable without a like. Wall needs a like. |
| Discovery | Drafts out. Listed when `discoveryExempt` or active with avatar + description. Contact is not a gate today because it does not exist. |
| After create | Setup checklist: avatar / description / claim handle. |
| Admin | `/admin/social/pages` and `/admin/social/pages/[id]`. Staff editor is not the public wizard. |
| Slice 8 | Live map still says polish open. |

### Group create — still one form

| Item | Standing |
| --- | --- |
| UI | `CreateGroupForm` on `/feed/groups`: name, category, visibility, description, optional join-form id. Full-screen layer. Page key `feed`. No group-wizard nav view. |
| Create | Writes a live group at once. Slug from name. Cover set later on the wall. Groups have **no avatar**. |
| Categories | Admin catalog. Seed kinds `general` \| `team` \| `association`. Team tools apply to team **and** association. |
| Visibility | `open` \| `closed` \| `invite`. Closed join → `requested`. Invite: stranger cannot request. |
| Membership | Roles `owner` \| `admin` \| `member`. Status `active` \| `invited` \| `requested`. New members get `rankId = null`. |
| Wall | Any active member may post. `createGroupWallPost` does not read a per-group moderation value. |
| Albums | Any active member may create a group album. |
| Invite / cover | Owner/admin (`canManageGroupMembers`). Join-request review also allows rank `canManageMembers`. |
| Ranks | `sf_social_group_ranks`: name, sort, `canAnnounce`, `canManageDocuments`, `canManageCalendar`, `canManageMembers`. Flags apply only when `role === 'member'`. Owner/admin create and assign ranks. Assigning a rank to the owner is refused. No cap. No defaults on create. |
| Transfer / delete | Owner only. Staff bypass additive. Rank cannot remove owner or admin. |
| Pin | Announcement is the only pin (`isAnnouncement`) and emits `product:social/group.announced`. |
| Holds | Pack `holdNewPostsForReview` sets `pendingReview`. `canViewPost`, home-feed SQL, permalink, and media serve show a held post to the author and Social staff. Group wall loader lists posts without that read check. |
| Approval | `groupsNeedApproval` only stamps `verifiedAt`. |
| Join form | Optional `formDefinitionId` on create today, gated by `allowGroupJoinForm`. |

## Target page wizard

Keep the existing engine, draft-then-publish, caps, handle claim after create, and Review + Create as the last action.

| Step | Fields | Required | Notes |
| --- | --- | --- | --- |
| 0 | Type / category | yes | Same seven cards. Auto-advance stays. |
| 1 | Name, description | name | Merge today’s name and description slides. Name still creates or updates the draft on leave. Description stays optional. Wizard description cap stays 160. Owner settings may stay longer after publish. |
| 2 | Email, telephone, website, WhatsApp, TikTok, Instagram | email | New Social page contact. Empty optional fields are fine. Invalid values refuse the step. |
| 3 | Avatar, cover | no | Same Media pickers and frame editor. Failed upload still allows publish. |
| last | Review + Create | — | Publish, ledger cap, default tabs. Preview shows contact once step 2 has values. |

Contact lives on the page, not on the owner profile. About, owner settings, and `/admin/social/pages/[id]` edit the same fields. Anyone who can open About sees the contact fields that are set. Discovery stays avatar + description.

Store contact as Social columns on `sf_social_pages`. Not Hero `extensions`. Not a second profile store.

| Field | Rule |
| --- | --- |
| Email | Required to leave step 2 and to publish a **new** page. Trimmed address with `@`. |
| Telephone | Optional. Digits, spaces, `+`, `-`, `(`, `)`. |
| Website | Optional. `http` or `https` URL. |
| WhatsApp | Optional. Same telephone shape, or a `https://wa.me/…` URL. |
| TikTok / Instagram | Optional. `@handle` or `https` URL on that network. |

Existing pages may keep a blank email. Owner settings and admin save stay allowed with a blank email until the owner fills it. A save that sends a non-empty invalid email is refused.

Account export includes the new page contact fields on the existing `sf_social_pages` row.

## Target group wizard

Reuse the page wizard engine and the same full-screen chrome. Replace `CreateGroupForm`. Directory Create a group goes to the first step.

Generalize the shell before group routes: path helpers, session persist key, and filled-field overlay must not stay page-only. Build the step list from the chosen category. Back may change category. Team → general drops the rank step and does not seed ranks. General → team adds the rank step.

| Step | Fields | Required | Notes |
| --- | --- | --- | --- |
| 0 | Type / category | yes | Cards from the admin group catalog. Auto-advance. |
| 1 | Name, description | name | Creates the draft group so later steps can bind a cover. |
| 2 | Cover image | no | Same Media picker / frame as the group wall. No group avatar. |
| 3 | Moderation and join visibility | yes | Moderation: `not_moderated` \| `moderated` \| `admins_only`. Default `not_moderated`. Visibility: `open` \| `closed` \| `invite`, default pack `defaultGroupJoinRule`. |
| 4 | Ranks and ACL | team / association | General skips this step. Seeded defaults count as done. |
| last | Create | — | Activates the group and lands on `/feed/g/[slug]`. |

Join-form id leaves create. After create, a closed group sets `formDefinitionId` on the group tools pane, gated by `allowGroupJoinForm`.

Persist: additive `status` `draft` \| `active` on `sf_social_groups`. Directory and `social-groups` list active groups. `/feed/g/[slug]` 404s a draft unless the viewer is the owner or Social staff. Draft resume is owner-or-staff. Existing groups migrate as `active`. No page-style publish ledger.

Until the rank slice (G3), every kind activates after step 3 + Create. After G3, a team or association stays draft until the rank step is done. A general group still activates after step 3 + Create.

Slug: draft slug is the group id. Activate slugifies the current name. A later rename does not change the slug in this plan. Group handles stay later.

Routes: `/feed/groups/new`, `/feed/groups/new/[step]`, `/feed/groups/d/[id]`, `/feed/groups/d/[id]/[step]`.

Recommended outline: a `group-wizard` nav view like `page-wizard`. That needs a decision that supersedes the clause that left group create on page key `feed`. Until that decision, the wizard keeps the current full-screen layer on `feed`.

`groupsNeedApproval` still only stamps `verifiedAt`. Account export includes group `status` and moderation.

## Group moderation

These three values are wall-post policy. They are not join visibility and not the pack-wide hold-for-review switch.

| Value | Who may post | What members see |
| --- | --- | --- |
| `not_moderated` | Any active member | Post is on the wall at once. Same as today. |
| `moderated` | Any active member | Post is held. Owner, admin, a rank with Moderate, and Social staff approve or reject. Author sees their held post. Other members do not. |
| `admins_only` | Owner and admin | Members and ranks read the wall and cannot post. |

Staff bypass stays additive. Ban, block, and `canInteract` still apply.

Do **not** reuse `pendingReview` for the group hold. Add a group-scoped hold on the post. `canViewPost`, home-feed SQL, permalink, group wall list, and media serve all use the same rule: author, group moderators for that group, and Social staff. Approving a group hold does not clear a staff hold. Approving a staff hold does not clear a group hold. A post may carry both.

After create, moderation may change:

- `moderated` → `not_moderated`: already-held posts stay held until approved or rejected.
- any → `admins_only`: existing member posts stay on the wall; new member posts are refused.
- `admins_only` → `not_moderated` or `moderated`: members may post again under the new rule.

## Team ranks and ACL

Owner and admin stay structural roles. Ranks add actions for a `member`. Only team and association categories get ranks.

On create, seed these seven ranks in this order:

1. Founder  
2. Co-founder  
3. Officer  
4. Veteran  
5. Member  
6. Recruit  
7. Honorary member  

The creator stays `role=owner`. The roster shows Founder as a **label** on the owner. Permissions still come from the owner role. Rank flags still apply only to `member`. Assigning a rank row to the owner stays refused.

Max **10** ranks per group. An eleventh create is refused. Existing team/association groups keep the ranks they already have. A team/association with zero ranks may receive the seven defaults once.

When someone becomes an active member of a team or association (open join, approved request, or accepted invite), assign **Recruit** when that rank exists. If Recruit was renamed or deleted, leave `rankId` null. Implementation should key Recruit off a seed id, not the display name.

| Flag | Meaning | Today |
| --- | --- | --- |
| Set rank | Assign ranks. Stored as allowed rank ids | Owner/admin assign any rank |
| Recruit | Invite, and approve or decline closed-group requests | Invite is owner/admin; request review also `canManageMembers` |
| Remove member | Remove an active member. Cannot remove owner or admin | Owner/admin; `canManageMembers` also removes |
| Post announcement | Mark a wall post as announcement | `canAnnounce` |
| Set sticky | Pin a wall post without announcement mail | Announcement is the only pin today |
| Moderate group | Approve held posts; hide or delete another member’s wall post or comment | No group moderator role |
| Create albums | Create group albums and add items | Any active member |
| Group assets | Add or remove group documents | `canManageDocuments` |
| Manage calendar | Host / manage group events while Events is on | `canManageCalendar` |

Cover edit stays owner/admin and Social staff.

Album rule: general groups, and team/association groups with zero ranks, keep any-active-member album create. A team/association with ranks uses the Create albums flag.

`canManageMembers` splits into Recruit and Remove member. Transfer and delete stay owner-only. Change owner is **not** a rank flag.

Default checks (owner may edit later). Set-rank defaults are stored as rank ids at seed time:

| Rank | Set rank | Recruit | Remove | Announce | Sticky | Moderate | Albums | Assets | Calendar |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Founder | all ranks | on | on | on | on | on | on | on | on |
| Co-founder | all except Founder | on | on | on | on | on | on | on | on |
| Officer | Veteran, Member, Recruit, Honorary | on | on | on | on | on | on | on | on |
| Veteran | off | off | off | off | off | off | off | off | off |
| Member | off | off | off | off | off | off | on | off | off |
| Recruit | off | off | off | off | off | off | off | off | off |
| Honorary member | off | off | off | off | off | off | off | off | off |

Owner and admin keep every flag without a rank row. A rank with Set rank may assign only stored rank ids, and never Founder unless that id is stored.

Sticky and announcement are two pins. Wall order: announcement, then sticky, then the rest. Announcement still emits `product:social/group.announced`. Sticky does not. A post may be both. Account export includes sticky and the new rank flags.

## Accepted choices (2026-12-19)

- Page wizard keeps Review + Create as the last step.
- Group wizard step 3 holds moderation **and** join visibility.
- Association uses the same rank step and default ranks as team.
- Sticky is its own pin. Announcement stays the pin that sends mail.
- Transfer stays owner-only. Change owner is not a rank flag.
- Page contact on About is visible to anyone who can open the page.
- New team/association members get Recruit when that rank exists.
- `admins_only` means owner and admin only.
- Remove member is its own rank flag.
- Owner roster shows Founder as a label. Permissions stay on the owner role.
- Group hold is separate from staff `pendingReview`.
- Existing pages may keep a blank contact email.
- General groups keep any-member album create.

## Issues found in review, and how the plan closed them

| Issue | Why it was wrong | Plan rule now |
| --- | --- | --- |
| Reuse `pendingReview` for group moderation | Held posts are visible only to author and Social staff. Group moderators could not approve. Group wall list does not apply `canViewPost`. | Separate group hold. Same read rule on wall, feed, permalink, media serve. |
| Assign Founder to the owner as a permission source | Rank flags apply only to `role === 'member'`. Assigning a rank to the owner is refused today. | Owner stays owner. Roster label Founder. |
| Skip rank step with the current engine | Step list is fixed. Shell paths and persist key are page-only. | Generalize shell. Build steps from category. |
| G1 activates team groups, G3 adds ranks | Team create would go live with no rank step. | Until G3, every kind activates after step 3. After G3, team/association wait for ranks. |
| P2 refuse empty email | Existing pages have no email. | Blank email allowed on existing pages. New publish requires email. |
| Rank-gate albums on every group | General groups have no ranks. Today any member can create a group album. | General and zero-rank teams keep any-member albums. |
| Contact visibility unspecified | About is public without a like. | Anyone who can open About sees contact. |
| Default rank on join unspecified | New members get `rankId = null`. | Recruit when that rank exists. |
| Remove member missing from ACL | Recruit is invite/review. Kick is a separate action. | Own Remove member flag. |
| `admins_only` vs ranks | Officers might be assumed to post. | Owner and admin only. |
| Set-rank “Veteran and below” | Breaks after rename or reorder. | Store allowed rank ids. |
| Draft group URLs | Pages 404 drafts for strangers. | Same for `/feed/g/[slug]`. |
| Join form dropped from create | Closed groups can bind a Forms definition today. | After create, group tools pane. |
| Sticky vs announcement | Today announcement is the only pin. | Two pins. Sticky sends no mail. |

## Remaining notes for the reviewer

These are still open or only lightly specified:

1. **Slice decisions, not yet decision files:** page contact columns; group `draft|active`; group-hold field; sticky field.
2. **Group wizard outline:** own `group-wizard` nav view, or stay on page key `feed`. Plan recommends its own view. Not accepted yet.
3. **Recruit identity:** join default should use a seed key so renaming Recruit does not break it.
4. **Promote to admin:** plan does not say whether the member’s rank stays on the roster after promotion. Rank flags stop applying once `role !== 'member'`.
5. **Owner draft list:** groups directory should list the owner’s drafts so a draft can be resumed. Pages already have draft resume URLs.
6. **Comments on a held group post:** plan covers the post read path. Comment create/read on a held post is not spelled out.
7. **Rate limits:** new writes should use the existing Social member-write `RateLimiter`. Not restated on every slice.
8. **Message packs:** new copy needs `en` and `hu` keys and the Social parity test.
9. **Admin group editor:** pages have `/admin/social/pages/[id]`. Groups have settings and a verified list, not a per-group staff editor. Plan leaves staff tools on the public group plus existing admin list.
10. **G1 then G3 activate rule** is a two-phase ship. Review whether team groups should stay draft from G1 until G3 instead.

## Slices

```text
P1 page slides + contact columns
  └─ P2 page About / owner settings / admin editor show contact
G1 group wizard chrome + steps 0–3 + draft status
  └─ G2 wall policy not_moderated / moderated / admins_only
       └─ G3 default ranks, max 10, new ACL flags, wizard step 4
            └─ G4 after-create rank, moderation, and join-form editors
```

Build page slices and group slices as separate chats. Do not start G2 inside G1. G1 generalizes the wizard shell. G3 adds the rank step.

### P1 — Page wizard steps and contact

Reshape slides to category → name+description → contact → photos → review. Persist contact on draft update and publish. Shared Zod. Email required to leave step 2 and to publish a new page.

- Success: draft with name and email publishes.
- Failure: missing name, missing email, unknown category, bad URL/handle; unverified email and caps still refuse.

Checks: `npm run lint`, `wizard/page-steps.test.ts`, `page-drafts.test.ts`, `npm run check:atomic` if schema changes.

### P2 — Contact on the live page

About lists set contact fields for anyone who can open About. Owner settings and admin editor edit them. Existing pages may save with a blank email.

- Success: owner save shows email and Instagram on About.
- Failure: a liker cannot save contact; a non-empty invalid email is refused.

Checks: `npm run lint`, page settings / admin tests, message-pack parity.

### G1 — Group wizard through moderation

Generalize the shell. Routes, category cards, name+description, cover, moderation + visibility. Draft on name leave. Create activates. Team/association activate with zero ranks until G3. `CreateGroupForm` goes away. Draft wall 404s for strangers.

- Success: Create lands on the wall with the chosen moderation and visibility.
- Failure: missing name or category; stranger cannot resume another draft or open a draft wall; staff-only create still refuses a member.

Checks: `npm run lint`, new group-wizard tests, `groups.test.ts`, `npm run check:atomic` if schema or routes change.

### G2 — Enforce wall policy

`createGroupWallPost` reads moderation. Group hold is separate from `pendingReview`. Held posts stay off other members’ walls, feeds, permalinks, and media serve. Group moderators can read and approve. Admins-only hides the composer from members and ranks.

- Success: not-moderated member post is visible at once; moderated post appears after a group moderator approves.
- Failure: member or rank post on admins-only refused; non-moderator cannot approve; staff hold stays held after group approve.

Checks: `npm run lint`, `groups.test.ts`, wall-policy test, `canViewPost` / feed-query / media-serve tests.

### G3 — Ranks, cap, ACL, step 4

Seed seven ranks for a new team or association. Step 4 edits names and checkmarks. Zero-rank team/association may receive defaults once. Eleventh rank refused. Owner roster label Founder. New members get Recruit. Album rule as above. Sticky without mail. Transfer owner-only. After this slice, a new team or association stays draft until step 4.

- Success: new team has seven ranks; owner shows Founder; new member is Recruit; Officer can recruit when that box is on.
- Failure: general skips ranks; eleventh rank refused; rank cannot transfer; rank cannot post on admins-only wall.

Checks: `npm run lint`, `group-tools.test.ts`, album tests, `npm run check:atomic` if rank columns change.

### G4 — After create

Group tools edit moderation, ranks, ACL, and the closed-group join form. Policy-change rules apply. Staff bypass additive.

- Success: owner renames Recruit and turns Moderate on.
- Failure: member without Set rank cannot change another member’s rank.

Checks: `npm run lint`, group-tools tests.

## Out of this plan

- Page handle claim stays on About after publish.
- Group handles (`sf_social_handles.kind = group`).
- Group avatar.
- CMS Pages, organizations, Chat, Notifications.
- Pack-wide hold-for-review stays a Social settings switch.
- ASN 1.0 must-have close (A2, B2, B3, B4, C1).

## Code map for the reviewer

| Area | Path |
| --- | --- |
| Page wizard slides | `packages/module-social/src/wizard/page-steps.tsx`, `page-step-schemas.ts` |
| Wizard engine | `packages/module-social/src/wizard/WizardShell.tsx`, `state.ts`, `paths.ts`, `persist.ts` |
| Page drafts / publish | `packages/module-social/src/pages.ts`, `pages-store.ts` |
| Page schema | `src/modules/social/schema.ts` `sf_social_pages` |
| Group create form | `packages/module-social/src/public/GroupActions.tsx` `CreateGroupForm` |
| Group store / wall | `packages/module-social/src/groups.ts`, `groups-store.ts` |
| Ranks / ACL | `packages/module-social/src/group-tools.ts` |
| Group schema | `src/modules/social/schema.ts` `sf_social_groups`, `sf_social_group_ranks` |
| Post read check | `packages/module-social/src/posts.ts` `canViewPost` |
| Feed SQL | `packages/module-social/src/feed-store.ts` |
| Media serve | `packages/module-social/src/media-serve-store.ts` |
| Albums | `packages/module-social/src/albums.ts` `canManageAlbumOwner` |
| Manifest / routes | `src/modules/social/manifest.ts` |

## Checks every slice

`npm run lint`, the named unit tests registered in `test:unit`, `npm run check:atomic` when schema, manifest routes, or a public door changes, and `npm run check:docs` when this plan or the live map changes. Do not weaken a check to pass it.
