---
kind: plan
last_verified: 2026-12-19
---
# Social page wizard update and group wizard

Page create already has a five-slide wizard. Group create is still one form on `/feed/groups`. This plan reshapes the page slides, adds page contact fields, and gives groups the same wizard engine. [architecture-current](./architecture-current.md) wins. This file does not move the ASN 1.0 queue. Page-wizard polish stays out of the Active must-have close until that lane says otherwise. Full review packet: [social-wizard-full-plan](./social-wizard-full-plan.md).

One slice is one chat. The chat ends when that slice’s checks pass.

Accepted page-wizard law stays: [2026-12-10-social-page-wizard](./decisions/2026-12-10-social-page-wizard.md). URLs stay `/feed/p/` and `/feed/g/`. No spaces table. CMS Pages stay optional via `sitePageId`. Staff Edit stays under `/admin`.

## Already standing

| Topic | Standing |
| --- | --- |
| Page wizard | Engine in `packages/module-social/src/wizard/`. Slides today: category (auto-advance), name (creates the draft), description (optional, 160), photos (avatar + cover), review (publish). Routes `/feed/pages/new/[step]` and `/feed/pages/d/[id]/[step]`. Outline: nav view `page-wizard`. Shell paths, persist key, and step list are page-only. |
| Page fields | `sf_social_pages`: name, description, avatar, cover, category, status draft\|active. No email, telephone, website, WhatsApp, TikTok, or Instagram. About shows description and owner settings (description + avatar). Discovery lists an active page with avatar and description. About is readable without a like. |
| Page categories | Seven platform types in `page-categories.ts`: community, team, venue, brand, organizer, media, project. |
| Group create | `CreateGroupForm` on `/feed/groups`: name, category, visibility, description, optional join-form id. Full-screen layer, page key `feed`. No group-wizard nav view ([2026-12-15-social-page-wizard-layout-view](./decisions/2026-12-15-social-page-wizard-layout-view.md)). Create writes the live group at once. Cover is set later on the wall. Slug comes from the name. |
| Group categories | Admin catalog. Seed kinds `general` \| `team` \| `association`. Team tools (ranks, documents, announcements) apply to team and association. |
| Group membership | Roles `owner` \| `admin` \| `member`. Visibility `open` \| `closed` \| `invite`. Any active member may post. Any active member may create a group album. Invite and cover edit are owner/admin (`canManageGroupMembers`). Join-request review also allows a rank with `canManageMembers`. New members get `rankId = null`. |
| Ranks | `sf_social_group_ranks`: name, sort, `canAnnounce`, `canManageDocuments`, `canManageCalendar`, `canManageMembers`. Rank flags apply only when `role === 'member'`. Owner/admin create and assign ranks. Assigning a rank to the owner is refused. No rank cap. No default ranks on create. Only the owner transfers or deletes. A rank cannot remove the owner or an admin. Announcement is the pin (`isAnnouncement`). |
| Holds | Pack hold-for-review is site-wide on posts (`pendingReview`). `canViewPost`, home-feed SQL, permalink, and media serve show a held post to the author and Social staff. Groups have no per-group post policy. The group wall loader lists posts without that read check. |

## Target slides

### Page wizard

Keep the existing engine, draft-then-publish, caps, handle claim after create, and review/Create as the last action.

| Step | Fields | Required | Notes |
| --- | --- | --- | --- |
| 0 | Type / category | yes | Same seven cards. Auto-advance stays. |
| 1 | Name, description | name | Merge today’s name and description slides. Name still creates or updates the draft on leave. Description stays optional. Keep the 160-character wizard cap; owner settings may stay longer after publish. |
| 2 | Email, telephone, website, WhatsApp, TikTok, Instagram | email | New Social page contact. Empty optional fields are fine. Invalid values refuse the step. |
| 3 | Avatar, cover | no | Same Media pickers and frame editor. Failed upload still allows publish. |
| last | Review + Create | — | Keep the current Review + Create step. Publish, ledger cap, and default tabs stay. Preview shows contact once step 2 has values. |

Contact lives on the page, not on the owner profile. About, owner settings, and `/admin/social/pages/[id]` edit the same fields. Anyone who can open About sees the contact fields that are set. Discovery stays avatar + description; contact is not a listing gate.

Store contact as Social columns on `sf_social_pages`. Do not put them in Hero `extensions`. Do not add a second profile store.

Contact formats:

| Field | Rule |
| --- | --- |
| Email | Required to leave step 2 and to publish a **new** page. Trimmed address with `@`. |
| Telephone | Optional. Digits, spaces, `+`, `-`, `(`, `)`. |
| Website | Optional. `http` or `https` URL. |
| WhatsApp | Optional. Same telephone shape, or a `https://wa.me/…` URL. |
| TikTok / Instagram | Optional. `@handle` or `https` URL on that network. |

Existing pages may keep a blank email. Owner settings and admin save stay allowed with a blank email until the owner fills it. A save that sends a non-empty invalid email is refused.

Account export includes the new page contact fields on the existing `sf_social_pages` row.

### Group wizard

Reuse the page wizard engine and the same full-screen chrome. Replace `CreateGroupForm`. Directory Create a group goes to the first step.

Generalize the shell before group routes: path helpers, session persist key, and filled-field overlay must not stay page-only. Build the step list from the chosen category. Back from a later step may change category; team → general drops the rank step and does not seed ranks.

| Step | Fields | Required | Notes |
| --- | --- | --- | --- |
| 0 | Type / category | yes | Cards from the admin group catalog (`general` / `team` / `association` kinds). Auto-advance. |
| 1 | Name, description | name | Creates the draft group so later steps can bind a cover. |
| 2 | Cover image | no | Same Media picker / frame as the group wall. Groups still have no avatar. |
| 3 | Moderation type and join visibility | yes | Moderation: `not_moderated` \| `moderated` \| `admins_only`. Default `not_moderated`. Visibility: `open` \| `closed` \| `invite`, defaulting to the pack `defaultGroupJoinRule`. |
| 4 | Ranks and ACL | team / association | Shown for team and association. General skips this step. Defaults may stay as seeded. |
| last | Create | — | Activates the group and lands on `/feed/g/[slug]`. |

Join-form id leaves the create flow. After create, a closed group sets `formDefinitionId` on the group tools pane, gated by `allowGroupJoinForm`.

Persist: additive `status` `draft` \| `active` on `sf_social_groups`. Directory and `social-groups` list active groups. `/feed/g/[slug]` 404s a draft unless the viewer is the owner or Social staff. Draft resume is owner-or-staff. Existing groups migrate as `active`. No page-style publish ledger.

Until G3, every kind activates after step 3 + Create. After G3, a team or association stays draft until the rank step is done (seeded defaults count as done). A general group still activates after step 3 + Create.

Slug: draft slug is the group id, same idea as a page draft. Activate slugifies the current name. A later rename does not change the slug in this plan (group handles stay later).

Routes: `/feed/groups/new`, `/feed/groups/new/[step]`, `/feed/groups/d/[id]`, `/feed/groups/d/[id]/[step]`. Recommended outline: a `group-wizard` nav view like `page-wizard`. That needs a decision that supersedes the clause that left group create on page key `feed`. Until that decision, the wizard keeps the current full-screen layer on `feed`.

`groupsNeedApproval` still only stamps `verifiedAt`. Account export includes group `status` and moderation on the existing group row.

## Group moderation

These three values are wall-post policy. They are not join visibility and not the pack-wide hold-for-review switch.

| Value | Who may post | What members see |
| --- | --- | --- |
| `not_moderated` | Any active member | Post is on the wall at once. Same as today. |
| `moderated` | Any active member | Post is held. Owner, admin, a rank with Moderate, and Social staff approve or reject. Author sees their held post. Other members do not. |
| `admins_only` | Owner and admin | Members and ranks read the wall and cannot post. |

Staff bypass stays additive: app admin / `admin.social` edit may post and moderate. Ban, block, and `canInteract` still apply.

Do **not** reuse `pendingReview` for the group hold. Add a group-scoped hold on the post (column or equivalent). `canViewPost`, home-feed SQL, permalink, group wall list, and media serve all use the same rule: author, group moderators for that group, and Social staff. Approving a group hold does not clear a staff hold. Approving a staff hold does not clear a group hold. A post may carry both.

After create, G4 may change moderation:

- `moderated` → `not_moderated`: already-held posts stay held until approved or rejected.
- any → `admins_only`: existing member posts stay on the wall; new member posts are refused.
- `admins_only` → `not_moderated` or `moderated`: members may post again under the new rule.

## Team ranks and ACL

Owner and admin stay structural roles. Ranks add actions for a `member`. Ranks do not write Core ACL. Only team and association categories get ranks.

On create, seed these seven ranks in this order:

1. Founder
2. Co-founder
3. Officer
4. Veteran
5. Member
6. Recruit
7. Honorary member

The creator stays `role=owner`. The roster shows Founder as a label on the owner. Permissions still come from the owner role. Rank flags still apply only to `member`. Assigning a rank row to the owner stays refused.

Max **10** ranks per group. An eleventh create is refused. Existing team/association groups keep the ranks they already have. A team/association with zero ranks may receive the seven defaults once.

When someone becomes an active member of a team or association (open join, approved request, or accepted invite), assign **Recruit** when that rank exists. If Recruit was renamed or deleted, leave `rankId` null.

Each rank is a row of checkmarks:

| Flag | Meaning | Today |
| --- | --- | --- |
| Set rank | Assign ranks. Stored as allowed rank ids, not “below this sort” | Owner/admin assign any rank |
| Recruit | Invite, and approve or decline closed-group requests | Invite is owner/admin; request review also `canManageMembers` |
| Remove member | Remove an active member. Cannot remove the owner or an admin | Owner/admin; `canManageMembers` also removes |
| Post announcement | Mark a wall post as announcement | `canAnnounce` |
| Set sticky | Pin a wall post without announcement mail | Announcement is the only pin today |
| Moderate group | Approve held posts; hide or delete another member’s wall post or comment | No group moderator role |
| Create albums | Create group albums and add items | Any active member |
| Group assets | Add or remove group documents | `canManageDocuments` |
| Manage calendar | Host / manage group events while Events is on | `canManageCalendar` |

Cover edit stays owner/admin and Social staff.

Album rule: general groups, and team/association groups with zero ranks, keep any-active-member album create. A team/association with ranks uses the Create albums flag.

`canManageMembers` splits into Recruit and Remove member. Transfer and delete stay owner-only. Staff transfer/delete stay additive. Change owner is not a rank flag.

Default checks (owner may edit them in the wizard and later on the group). Set-rank defaults are stored as the ids of those ranks at seed time:

| Rank | Set rank | Recruit | Remove | Announce | Sticky | Moderate | Albums | Assets | Calendar |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Founder | all ranks | on | on | on | on | on | on | on | on |
| Co-founder | all except Founder | on | on | on | on | on | on | on | on |
| Officer | Veteran, Member, Recruit, Honorary | on | on | on | on | on | on | on | on |
| Veteran | off | off | off | off | off | off | off | off | off |
| Member | off | off | off | off | off | off | on | off | off |
| Recruit | off | off | off | off | off | off | off | off | off |
| Honorary member | off | off | off | off | off | off | off | off | off |

Owner and admin keep every flag without needing a rank row. A rank with Set rank may assign only the ranks whose ids are stored, and never Founder unless that id is stored.

Sticky and announcement are two pins. Wall order: announcement, then sticky, then the rest. Announcement still emits `product:social/group.announced`. Sticky does not. A post may be both. Account export includes sticky and the new rank flags.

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

Reshape slides to category → name+description → contact → photos → review. Add contact persist on draft update and publish. Wizard and server share one Zod schema. Email required to leave step 2 and to publish a new page. Optional fields validate when present.

- Success: a draft with name and email publishes; About can read the stored contact after P2.
- Failure: missing name, missing email, unknown category, or a bad URL/handle refuses; unverified email and the draft/publish caps still refuse.

Checks: `npm run lint`, `wizard/page-steps.test.ts`, `page-drafts.test.ts`, `npm run check:atomic` if schema changes.

### P2 — Contact on the live page

About lists the contact fields that are set, for anyone who can open About. Owner settings and `/admin/social/pages/[id]` edit them. Staff save still audits. Discovery gate unchanged. Existing pages may save with a blank email.

- Success: owner save shows email and Instagram on About.
- Failure: a liker cannot save contact; a non-empty invalid email is refused.

Checks: `npm run lint`, page settings / admin tests, message-pack parity for new keys.

### G1 — Group wizard through moderation

Generalize the wizard shell. Wizard routes, category cards, name+description, cover, moderation + visibility. Draft create on name leave. Create activates the group. Team/association activate with zero ranks until G3. `CreateGroupForm` goes away. Caps and `groupWhoCanCreate` stay. Draft `/feed/g/[slug]` 404s for strangers.

- Success: a member finishes Create and lands on the wall with the chosen moderation and visibility.
- Failure: missing name or category refuses; a stranger cannot resume someone else’s draft or open a draft wall; staff-only create still refuses a member.

Checks: `npm run lint`, new group-wizard tests, `groups.test.ts`, `npm run check:atomic` if schema or routes change.

### G2 — Enforce wall policy

`createGroupWallPost` reads the group moderation value. Group hold is separate from `pendingReview`. Held posts stay off other members’ walls, feeds, permalinks, and media serve until approve. Group moderators can read and approve. Admins-only hides the composer from members and ranks.

- Success: not-moderated member post is visible to members at once; moderated post appears after a group moderator approves.
- Failure: a member or rank post on an admins-only group is refused; a non-moderator cannot approve; a staff hold stays held after a group approve.

Checks: `npm run lint`, `groups.test.ts`, wall-policy test, `canViewPost` / feed-query / media-serve tests.

### G3 — Ranks, cap, ACL, step 4

Seed the seven ranks for a new team or association. Wizard step 4 edits names and checkmarks. A zero-rank team or association may receive the seven defaults once. Eleventh rank refused. `resolveGroupPermissions` reads the new flags. Owner roster label is Founder. New members get Recruit. Album create follows the album rule above. Sticky pins without announcement mail. Transfer stays owner-only; staff still transfer. After this slice, a new team or association stays draft until step 4.

- Success: a new team has seven ranks; the owner shows Founder; a new member is Recruit; Officer can recruit when that box is on.
- Failure: general group skips ranks; an eleventh rank is refused; a rank cannot transfer ownership; a rank cannot post on an admins-only wall.

Checks: `npm run lint`, `group-tools.test.ts`, album tests, `npm run check:atomic` if rank columns change.

### G4 — After create

Group members/tools UI edits moderation, ranks, ACL, and the closed-group join form. Same flags as the wizard. Policy-change rules above apply. Staff bypass stays additive.

- Success: owner renames Recruit and turns Moderate on.
- Failure: a member without Set rank cannot change another member’s rank.

Checks: `npm run lint`, group-tools tests.

## Out of this plan

- Page handle claim stays on About after publish.
- Group handles (`sf_social_handles.kind = group`) stay later.
- Group avatar.
- CMS Pages, organizations, Chat, Notifications.
- Pack-wide hold-for-review stays a Social settings switch, separate from the group hold.
- ASN 1.0 must-have close (A2, B2, B3, B4, C1) stays ahead of this polish unless the live map moves it.

## Plan choices (2026-12-19)

Accepted for this plan:

- Page wizard keeps Review + Create as the last step.
- Group wizard step 3 holds moderation and join visibility.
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

Still to record as decisions in the slice that needs them:

1. Page contact columns and email required at publish for new pages.
2. Group `status` draft\|active, and whether group create gets its own nav view.
3. Group-scoped hold column (or equivalent) beside `pendingReview`.
4. Sticky column (or equivalent) beside `isAnnouncement`.

## Checks every slice

`npm run lint`, the named unit tests registered in `test:unit`, `npm run check:atomic` when schema, manifest routes, or a public door changes, and `npm run check:docs` when this plan or the live map changes. Do not weaken a check to pass it.
