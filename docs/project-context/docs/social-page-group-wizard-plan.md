---
kind: plan
last_verified: 2026-12-19
---
# Social page wizard update and group wizard

Page create already has a five-slide wizard. Group create is still one form on `/feed/groups`. This plan first makes group and page walls use `canViewPost`, then reshapes the page slides, adds page contact fields, and gives groups the same wizard engine. [architecture-current](./architecture-current.md) wins. Accepted law: [2026-12-19-social-wall-read-check](./decisions/2026-12-19-social-wall-read-check.md), [2026-12-19-social-wizard-settled](./decisions/2026-12-19-social-wizard-settled.md). Full packet: [social-wizard-full-plan](./social-wizard-full-plan.md).

One slice is one chat. The chat ends when that slice’s checks pass.

Accepted page-wizard law stays: [2026-12-10-social-page-wizard](./decisions/2026-12-10-social-page-wizard.md). URLs stay `/feed/p/` and `/feed/g/`. No spaces table. CMS Pages stay optional via `sitePageId`. Staff Edit stays under `/admin`. Staff bypass stays additive.

## Already standing

| Topic | Standing |
| --- | --- |
| Page wizard | Engine in `packages/module-social/src/wizard/`. Slides today: category (auto-advance), name (creates the draft), description (optional, 160), photos (avatar + cover), review (publish). Routes `/feed/pages/new`, `/feed/pages/new/[step]`, and `/feed/pages/d/[id]/[step]`. Outline: nav view `page-wizard`. |
| Page fields | `sf_social_pages`: name, description, avatar, cover, category, status draft\|active. No contact columns. Names are not unique. About shows description and owner settings. Discovery lists an active page with avatar and description. About is readable without a like. |
| Page publish | `decidePublishPage` checks owner, publish cap, and category. It does not check name, unique name, or contact. |
| Group create | `CreateGroupForm` on `/feed/groups`: name, category, visibility, description, optional join-form id. Full-screen layer, page key `feed`. Create writes the live group at once. Cover is set later on the wall. Slug comes from the name. No draft status, no verified-email gate, no draft cap. |
| Group categories | Admin catalog. Seed kinds `general` \| `team` \| `association`. Team tools apply to team and association. |
| Group membership | Roles `owner` \| `admin` \| `member`. Visibility `open` \| `closed` \| `invite`. Any active member may post. Any active member may create a group album. Invite and cover edit are owner/admin. Join-request review also allows a rank with `canManageMembers`. New members get `rankId = null`. General groups cannot remove a member today. |
| Ranks | `sf_social_group_ranks`: name, sort, `canAnnounce`, `canManageDocuments`, `canManageCalendar`, `canManageMembers`. Rank flags apply only when `role === 'member'`. Owner/admin create and assign ranks. Assigning a rank to the owner is refused. No rank cap. No default ranks on create. Only the owner transfers or deletes. Many group tools have no staff path today. |
| Holds | Pack hold-for-review sets `pendingReview`. `canViewPost`, home-feed SQL, permalink, media serve, group walls, and page walls show a held post to the author and Social staff. W0 is in tree. |
| Bans | Site-wide Social `bannedAt` and member block exist. There is no page ban list and no group ban list. |

## Slice order

```text
W0 wall read-check (done)
  └─ P1 page slides + contact columns + unique page names
       └─ P2 page About / owner settings / admin editor show contact
G1 group wizard chrome + draft status + unique names + steps through visibility
  └─ G2 wall policy not_moderated / moderated / admins_only
       └─ G3 six ranks, max 10, new ACL flags, wizard rank step
            └─ G4 after-create rank, moderation, and join-form editors (done)
```

W0, P1, P2, G1, G2, G3, and G4 are in tree. The wizard plan is done.

## W0 — Wall read-check (done)

Group walls and page walls show a post only when `canViewPost` allows that viewer. `SocialGroupPage` and `SocialPagePage` load candidate rows, then `filterWallPostsForViewer` keeps only posts that pass. A held post, a staff-hidden post, a post by a blocked author, and a post by a hidden author stay off the wall for a member or liker who is not the author and not Social staff. The author still sees their own held post.

Decision: [2026-12-19-social-wall-read-check](./decisions/2026-12-19-social-wall-read-check.md). Tests: `packages/module-social/src/wall-read.test.ts`.

## Target slides

### Page wizard

Keep the existing engine, draft-then-publish, caps, handle claim after create, and Review + Create as the last action.

| Step | Fields | Required | Notes |
| --- | --- | --- | --- |
| 0 | Type / category | yes | Same seven cards. Auto-advance stays. |
| 1 | Name, description | name | Merge today’s name and description slides. Name still creates or updates the draft on leave. Description stays optional. Wizard description cap stays 160. Owner settings may stay longer after publish. Name must be unique after trim, ignoring case, among page drafts and live pages. The check is an application check, not a unique index. |
| 2 | Email, telephone, website, WhatsApp, TikTok, Instagram | email | New Social page contact. Empty optional fields are fine. Invalid values refuse the step. |
| 3 | Avatar, cover | no | Same Media pickers and frame editor. Failed upload still allows publish. |
| last | Review + Create | — | Publish, ledger cap, default tabs. Server publish refuses a blank name, a taken name, a blank or invalid email, and any invalid optional contact value. Preview shows contact once step 2 has values. |

Contact lives on the page, not on the owner profile. About, owner settings, and `/admin/social/pages/[id]` edit the same fields. Owner, page admins, and Social staff may edit contact. Anyone who can open About sees the contact fields that are set. Field-level view access stays later. Discovery stays avatar + description.

Store contact as Social columns on `sf_social_pages`. Not Hero `extensions`. Not a second profile store.

| Field | Rule |
| --- | --- |
| Email | Required to leave step 2 and to publish a **new** page. Trimmed address with exactly one `@`, a non-empty local part, and a domain that contains a dot. |
| Telephone | Optional. Format check: digits, spaces, `+`, `-`, `(`, `)`. |
| Website | Optional. `http` or `https` URL. |
| WhatsApp | Optional. Same telephone format, or a `https://wa.me/…` URL. |
| TikTok / Instagram | Optional. `@handle` or `https` URL on that network. Contact links use `rel="nofollow ugc noopener"`. |

Existing pages may keep a blank email. Owner settings and admin save stay allowed with a blank email until the owner fills it. A save that sends a non-empty invalid email is refused. Existing duplicate page names stay until an owner or staff renames one. A save that keeps a row’s own current name is allowed even when that name is duplicated. A new draft, or a rename to a different name, cannot take a name already used by another page draft or live page. Owner settings, page admins, and `/admin/social/pages/[id]` use that same rename check after publish. Do not add a unique index on the name.

Account export includes the new page contact fields on the existing `sf_social_pages` row. Persist the contact keys in the wizard session overlay. Review re-saves contact with the other draft fields. `updatePageDraftAction` uses the Social member-write `RateLimiter`.

### Group wizard

Reuse the page wizard engine and the same full-screen chrome. Replace `CreateGroupForm`. Directory Create a group goes to the first step.

Generalize the shell before group routes: path helpers, session persist key, and filled-field overlay must not stay page-only. Build the step list from the chosen category and key statuses by step id. The draft page builds the steps from the stored category before hydrating. Back may change category. Team → general drops the rank step and does not seed ranks. General → team adds the rank step.

| Step | Fields | Required | Notes |
| --- | --- | --- | --- |
| 0 | Type / category | yes | Cards from the admin group catalog. Auto-advance. |
| 1 | Name, description | name | Creates the draft group so later steps can bind a cover. Name must be unique after trim, ignoring case, among group drafts and live groups. The check is an application check, not a unique index. Requires verified email and pack `groupDraftsPerUser` (default 5). Staff do not skip that cap. |
| 2 | Cover image | no | Same Media picker / frame as the group wall. No group avatar. |
| 3 | Join visibility | yes | Visibility: `open` \| `closed` \| `invite`, default pack `defaultGroupJoinRule`. G1 does not offer moderation. Wall policy stays `not_moderated` until G2. |
| 4 | Ranks and ACL | team / association | Shown after G3. General skips this step. Seeded defaults count as done. |
| last | Create or Save draft | — | A general group activates and lands on `/feed/g/[slug]`. From G1 until G3, a team or association last action is Save draft. It does not activate. The owner resumes at `/feed/groups/d/[id]/[step]`. After G3, the rank step then Create activates the team or association. |

Join-form id leaves create. After create, a closed group sets `formDefinitionId` on the group tools pane, gated by `allowGroupJoinForm`.

Persist: additive `status` `draft` \| `active` on `sf_social_groups`. Directory and `social-groups` list active groups. `/feed/groups` also lists the owner’s drafts so a draft can be resumed. A draft is refused on every read and write except owner or Social staff resume: wall, join, invite, post, album, composer group choice, audience change, particle lists, entity header, and Events hosting. `/feed/g/[slug]` 404s a draft unless the viewer is the owner or Social staff. Existing groups migrate as `active`. No page-style publish ledger.

Slug: draft slug is the group id. Activate slugifies the current name. If that slug is empty or taken, keep the group id. A later rename does not change the slug. Group handles stay later.

Routes: `/feed/groups/new`, `/feed/groups/new/[step]`, `/feed/groups/d/[id]/[step]`. Group create stays on the current full-screen layer and page key `feed`. No `group-wizard` nav view.

`groupsNeedApproval` still only stamps `verifiedAt`. Account export includes group `status` and, after G2, moderation. Existing duplicate group names stay until an owner or staff renames one. A save that keeps a row’s own current name is allowed even when that name is duplicated. A later group rename still refuses a taken name and does not change the slug. Do not add a unique index on the name.

## Group moderation

These three values are wall-post policy. They are not join visibility and not the pack-wide hold-for-review switch. G2 adds them. G1 does not offer them.

| Value | Who may post | What members see |
| --- | --- | --- |
| `not_moderated` | Any active member | Post is on the wall at once. Same as today. |
| `moderated` | Any active member | Post is held. Owner, admin, a rank with Moderate, and Social staff approve or reject. Author sees their held post. Other members do not. No comments until approval. |
| `admins_only` | Owner and admin | Members and ranks read the wall and cannot post. |

Staff bypass stays additive. Ban, block, and `canInteract` still apply. Non-members still cannot post.

Do **not** reuse `pendingReview` for the group hold. Add a group-scoped hold on the post. `canViewPost`, home-feed SQL, permalink, group wall list, and media serve all use the same rule: author, group moderators for that group, and Social staff. Before G3, the only group moderators are owner, admin, and Social staff. Approving a group hold does not clear a staff hold. Approving a staff hold does not clear a group hold. A post may carry both. `narrowerBoundMediaOwner` ORs the group hold the same way it ORs `pendingReview`.

While a group hold is set, refuse an audience change. Reject hides the post with a group-moderator hide that group moderators can restore. That hide is not `staffHidden`.

After create, moderation may change:

- `moderated` → `not_moderated`: already-held posts stay held until approved or rejected.
- any → `admins_only`: existing member posts stay on the wall; new member posts are refused.
- `admins_only` → `not_moderated` or `moderated`: members may post again under the new rule.

## Team ranks and ACL

Owner and admin stay structural roles. Ranks add actions for a `member`. Only team and association categories get ranks. Ranks seed when the team or association draft reaches the rank step.

On create, seed these six ranks in this order:

1. Co-founder
2. Officer
3. Veteran
4. Member
5. Recruit
6. Honorary member

The creator stays `role=owner`. The roster shows Founder as a label on the owner. There is no Founder rank row. Permissions still come from the owner role. Rank flags still apply only to `member`. Assigning a rank row to the owner stays refused. Promoting a member to admin clears the rank, as the code already does.

Max **10** ranks per group. An eleventh create is refused. Existing team/association groups keep the ranks they already have. A team/association with zero ranks may receive the six defaults once.

When someone becomes an active member of a team or association (open join, approved request, or accepted invite), assign **Recruit** when that rank exists. Key Recruit off a seed id, not the display name. If Recruit was renamed or deleted, leave `rankId` null.

| Flag | Meaning | Today |
| --- | --- | --- |
| Set rank | Assign ranks. Stored as allowed rank ids. The target’s current rank must also be in that set. No self-assignment. A rank created later is assignable only by owner and admin until an owner adds its id. | Owner/admin assign any rank |
| Recruit | Invite, and approve or decline closed-group requests | Invite is owner/admin; request review also `canManageMembers` |
| Remove member | Remove an active member. Cannot remove owner or admin | Team tools only; general groups cannot remove today |
| Post announcement | Mark a wall post as announcement | `canAnnounce` |
| Set sticky | Pin a wall post without announcement mail | Announcement is the only pin today |
| Moderate group | Approve held posts; hide or delete another member’s wall post or comment | No group moderator role |
| Create albums | Create group albums and add items | Any active member |
| Group assets | Add or remove group documents | `canManageDocuments` |
| Manage calendar | Host / manage group events while Events is on | `canManageCalendar` |

Cover edit stays owner/admin and Social staff. Owner and admin may remove a member from a general group. Social staff stay additive on every group tool this plan touches, including transfer, delete, ranks, invite, remove, documents, announce, join-form bind, and albums.

Album rule: general groups, and team/association groups with zero ranks, keep any-active-member album create. A team/association with ranks uses the Create albums flag.

`canManageMembers` splits into Recruit and Remove member. An existing rank with `canManageMembers` gets both flags. Transfer and delete stay owner-only. Change owner is not a rank flag. Co-founder cannot delete or transfer the group.

Default checks (owner may edit later). Set-rank defaults are stored as rank ids at seed time:

| Rank | Set rank | Recruit | Remove | Announce | Sticky | Moderate | Albums | Assets | Calendar |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Co-founder | all six | on | on | on | on | on | on | on | on |
| Officer | Veteran, Member, Recruit, Honorary | on | on | on | on | on | on | on | on |
| Veteran | off | off | off | off | off | off | off | off | off |
| Member | off | off | off | off | off | off | on | off | off |
| Recruit | off | off | off | off | off | off | off | off | off |
| Honorary member | off | off | off | off | off | off | off | off | off |

Owner and admin keep every flag without a rank row. A rank with Set rank may assign only stored rank ids, and only when the target’s current rank is also stored.

Sticky and announcement are two pins. Wall order: announcement, then sticky, then the rest. Announcement still emits `product:social/group.announced`. Sticky does not. A post may be both. Account export includes sticky and the new rank flags.

## Slices

### P1 — Page wizard steps and contact

Reshape slides to category → name+description → contact → photos → review. Persist contact on draft update and publish. Shared Zod. Unique page names from draft naming. Email required to leave step 2 and to publish a new page. Server publish repeats those checks.

- Success: a draft with a unique name and a valid email publishes.
- Failure: missing name, taken name, missing or invalid email, unknown category, bad URL/handle/phone; unverified email and caps still refuse.

Checks: `npm run lint`, `wizard/page-steps.test.ts`, `page-drafts.test.ts`, `npm run check:atomic` if schema changes.

### P2 — Contact on the live page

About lists set contact fields for anyone who can open About. Owner settings, page admins, and the admin editor edit them. A rename on those forms still refuses a taken name. Staff save still audits. Discovery gate unchanged. Existing pages may save with a blank email.

- Success: owner save shows email and Instagram on About.
- Failure: a liker cannot save contact; a non-empty invalid email is refused; a rename to a taken name is refused.

Checks: `npm run lint`, page settings / admin tests, message-pack parity.

### G1 — Group wizard through visibility

Generalize the shell. Routes, category cards, name+description, cover, join visibility. Draft create on name leave. Verified email and `groupDraftsPerUser`. Unique group names by application check. General Create activates. Team/association last action is Save draft and stays draft until G3. `/feed/groups` lists the owner’s drafts. `CreateGroupForm` goes away. Draft reads and writes 404 or refuse for strangers. Wall policy stays `not_moderated`.

- Success: a general group finishes Create and lands on the wall with the chosen visibility. A team Save draft stays draft and can be resumed by the owner.
- Failure: missing name or category; taken name; stranger cannot resume another draft or open a draft wall; staff-only create still refuses a member; unverified email and the draft cap refuse; a team Create does not activate the group.

Checks: `npm run lint`, new group-wizard tests, `groups.test.ts`, `npm run check:atomic` if schema or routes change.

### G2 — Enforce wall policy

`createGroupWallPost` reads moderation. Group hold is separate from `pendingReview`. Held posts stay off other members’ walls, feeds, permalinks, and media serve. Group moderators can read and approve. Admins-only hides the composer from members and ranks. Audience change is refused while the group hold is set. Reject uses a group-moderator hide. No comments until approval.

- Success: not-moderated member post is visible at once; moderated post appears after a group moderator approves.
- Failure: member or rank post on admins-only refused; non-moderator cannot approve; staff hold stays held after group approve; held post cannot change audience; comment on a held post is refused.

Checks: `npm run lint`, `groups.test.ts`, wall-policy test, `canViewPost` / feed-query / media-serve tests.

### G3 — Ranks, cap, ACL, rank step

Seed the six ranks for a new team or association. Wizard rank step edits names and checkmarks. A zero-rank team or association may receive defaults once. Eleventh rank refused. Owner roster label is Founder. New members get Recruit. Album rule as above. Sticky without mail. Transfer stays owner-only. Staff path on every group tool this slice touches. After this slice, a new team or association stays draft until the rank step.

- Success: new team has six ranks; owner shows Founder; new member is Recruit; Officer can recruit when that box is on.
- Failure: general skips ranks; eleventh rank refused; rank cannot transfer; rank cannot post on admins-only wall; Officer cannot change a Co-founder’s rank.

Checks: `npm run lint`, `group-tools.test.ts`, album tests, `npm run check:atomic` if rank columns change.

### G4 — After create (done)

Group tools edit moderation, ranks, ACL, and the closed-group join form. A rename still refuses a taken name. Policy-change rules apply. Staff bypass additive.

- Success: owner renames Recruit and turns Moderate on.
- Failure: member without Set rank cannot change another member’s rank.

Checks: `npm run lint`, group-tools tests.

## Out of this plan

- Page handle claim stays on About after publish.
- Group handles (`sf_social_handles.kind = group`).
- Group avatar.
- CMS Pages, organizations, Chat, Notifications.
- Pack-wide hold-for-review stays a Social settings switch.
- Page and group ban lists.
- Field-level contact view access.
- ASN 1.0 must-have close (A2, B2, B3, B4, C1).

## Checks every slice

`npm run lint`, the named unit tests registered in `test:unit`, `npm run check:atomic` when schema, manifest routes, or a public door changes, and `npm run check:docs` when this plan or the live map changes. Do not weaken a check to pass it.
