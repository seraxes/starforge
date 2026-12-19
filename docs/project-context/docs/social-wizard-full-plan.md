---
kind: plan
last_verified: 2026-12-19
---
# Social wizard — full plan

This is the complete Social wall, page-wizard, and group-wizard plan as of 2026-12-19, after the review and the settled choices.

Working plan used for slices: [social-page-group-wizard-plan](./social-page-group-wizard-plan.md).  
Live map: [architecture-current](./architecture-current.md). The live map wins if this file disagrees with it.  
Owner README: `src/modules/social/README.md`.  
Accepted wall law: [2026-12-19-social-wall-read-check](./decisions/2026-12-19-social-wall-read-check.md).  
Accepted wizard law: [2026-12-19-social-wizard-settled](./decisions/2026-12-19-social-wizard-settled.md).  
Accepted page-wizard law: [2026-12-10-social-page-wizard](./decisions/2026-12-10-social-page-wizard.md).  
Page wizard outline: [2026-12-15-social-page-wizard-layout-view](./decisions/2026-12-15-social-page-wizard-layout-view.md).

W0, P1, P2, G1, G2, G3, and G4 are in tree. The wizard plan is done.

One slice is one chat. Staff Edit stays under `/admin`. Public URLs stay `/feed/p/` and `/feed/g/`. No spaces table. CMS Pages stay optional via `sitePageId`. Ranks do not write Core ACL. App admin / `admin.social` edit stay additive on ownership-gated actions.

## Settled choices (2026-12-19)

- Walls use the same `canViewPost` check as the feed, in their own slice before page contact work.
- Page and group names are unique after trim, ignoring case, from the moment a draft is named. The check is an application check, not a unique index. Existing duplicates stay until rename. A save that keeps a row’s own current name is allowed. A later rename still refuses a taken name.
- Publish checks name, unique name, email syntax, and phone format on the server.
- Contact on About stays public for now. Owner, page admins, and Social staff may edit contact.
- G1 offers join visibility only. Wall policy stays `not_moderated` until G2.
- From G1 until G3, a team or association last action is Save draft. It does not activate. After G3, the rank step then Create activates it.
- Group create stays on the current full-screen layer and page key `feed`. No `group-wizard` nav view.
- A draft group is fenced on every read and write. Owner and Social staff may resume it.
- Group drafts use a verified-email gate and pack `groupDraftsPerUser` (default 5). Staff do not skip that cap. `/feed/groups` lists the owner’s drafts.
- Owner and admin may remove a member from a general group. Staff stay additive.
- While a group hold is set, the author cannot change the post audience.
- Rejecting a group-held post hides it with a group-moderator hide that group moderators can restore.
- No comments on a held post until it is approved. Non-members still cannot post.
- Seed six ranks: Co-founder, Officer, Veteran, Member, Recruit, Honorary member. Founder is the owner label only.
- Set rank requires the target’s current rank to be in the actor’s allowed set. No self-assignment.
- An existing `canManageMembers` rank gets both Recruit and Remove member.
- Delete and transfer stay owner-only.
- Page and group ban lists stay later work.
- Recruit is keyed by a seed id. Ranks seed when the draft reaches the rank step. If activate cannot make a usable slug, keep the group id.

## Current product (tree)

### Page wizard — already shipped, slices 1–7

| Item | Standing |
| --- | --- |
| Engine | `packages/module-social/src/wizard/`. Step shape `{ id, title, schema, component, optional, autoAdvance, onLeave }`. Shared Zod. Status `untouched\|valid\|invalid\|skipped`. Back always. Forward only to `furthestValid + 1`. |
| Slides today | category (auto-advance) → name (creates draft) → description (optional, 160, skippable) → photos (avatar + cover) → review (publish). |
| Routes | `/feed/pages/new`, `/feed/pages/new/[step]`, `/feed/pages/d/[id]/[step]`. |
| Outline | Nav view `page-wizard`. Full-screen layer. Desktop: step left, live header right. Mobile: compact preview. |
| Persist | Session key `sf-social-page-wizard:`. Shell hrefs are page-only. |
| Draft | `sf_social_pages.status` `draft\|active`. Draft slug = id. Name leave creates the draft. Publish flips to active, writes the 7×24h ledger, copies category default tabs. |
| Caps | Drafts per user default 5. Publishes per rolling 7 days default 3. Verified email required. Staff do not skip caps. |
| Categories | Seven platform types in `page-categories.ts`: community, team, venue, brand, organizer, media, project. Not group categories. |
| Fields | name, description, avatar, cover, category. **No** email, telephone, website, WhatsApp, TikTok, Instagram. Names are not unique. |
| Publish | `decidePublishPage` checks owner, publish cap, and category only. |
| About | Description + owner settings (description + avatar). Handle claim after publish. About is readable without a like. Wall needs a like. |
| Discovery | Drafts out. Listed when `discoveryExempt` or active with avatar + description. |
| After create | Setup checklist: avatar / description / claim handle. |
| Admin | `/admin/social/pages` and `/admin/social/pages/[id]`. Staff editor is not the public wizard. |
| Walls | Page walls and group walls keep a post only when `canViewPost` allows that viewer. W0 is in tree. |

### Group create — still one form

| Item | Standing |
| --- | --- |
| UI | `CreateGroupForm` on `/feed/groups`: name, category, visibility, description, optional join-form id. Full-screen layer. Page key `feed`. No group-wizard nav view. |
| Create | Writes a live group at once. Slug from name. Cover set later on the wall. Groups have **no avatar**. No draft status, no verified-email gate, no draft cap. Names are not unique. |
| Categories | Admin catalog. Seed kinds `general` \| `team` \| `association`. Team tools apply to team **and** association. |
| Visibility | `open` \| `closed` \| `invite`. Closed join → `requested`. Invite: stranger cannot request. |
| Membership | Roles `owner` \| `admin` \| `member`. Status `active` \| `invited` \| `requested`. New members get `rankId = null`. General groups cannot remove a member. |
| Wall | Any active member may post. `createGroupWallPost` does not read a per-group moderation value. Group walls keep a post only when `canViewPost` allows that viewer. |
| Albums | Any active member may create a group album. |
| Invite / cover | Owner/admin (`canManageGroupMembers`). Join-request review also allows rank `canManageMembers`. |
| Ranks | `sf_social_group_ranks`: name, sort, `canAnnounce`, `canManageDocuments`, `canManageCalendar`, `canManageMembers`. Flags apply only when `role === 'member'`. Owner/admin create and assign ranks. Assigning a rank to the owner is refused. No cap. No defaults on create. |
| Transfer / delete | Owner only. Many group tools have no staff path today. Rank cannot remove owner or admin. |
| Pin | Announcement is the only pin (`isAnnouncement`) and emits `product:social/group.announced`. |
| Holds | Pack `holdNewPostsForReview` sets `pendingReview`. `canViewPost`, home-feed SQL, permalink, and media serve show a held post to the author and Social staff. |
| Approval | `groupsNeedApproval` only stamps `verifiedAt`. |
| Join form | Optional `formDefinitionId` on create today, gated by `allowGroupJoinForm`. |
| Bans | Site-wide Social `bannedAt` and member block exist. No page or group ban list. |

## Target page wizard

Keep the existing engine, draft-then-publish, caps, handle claim after create, and Review + Create as the last action.

| Step | Fields | Required | Notes |
| --- | --- | --- | --- |
| 0 | Type / category | yes | Same seven cards. Auto-advance stays. |
| 1 | Name, description | name | Merge today’s name and description slides. Name still creates or updates the draft on leave. Description stays optional. Wizard description cap stays 160. Name unique after trim, ignoring case, by application check. |
| 2 | Email, telephone, website, WhatsApp, TikTok, Instagram | email | New Social page contact. Empty optional fields are fine. Invalid values refuse the step. |
| 3 | Avatar, cover | no | Same Media pickers and frame editor. Failed upload still allows publish. |
| last | Review + Create | — | Server publish refuses a blank name, a taken name, a blank or invalid email, and any invalid optional contact value. |

Contact lives on the page, not on the owner profile. About, owner settings, and `/admin/social/pages/[id]` edit the same fields. Owner, page admins, and Social staff may edit contact. Anyone who can open About sees the contact fields that are set. Discovery stays avatar + description.

Store contact as Social columns on `sf_social_pages`. Not Hero `extensions`. Not a second profile store.

| Field | Rule |
| --- | --- |
| Email | Required to leave step 2 and to publish a **new** page. Trimmed address with exactly one `@`, a non-empty local part, and a domain that contains a dot. |
| Telephone | Optional. Format check: digits, spaces, `+`, `-`, `(`, `)`. |
| Website | Optional. `http` or `https` URL. |
| WhatsApp | Optional. Same telephone format, or a `https://wa.me/…` URL. |
| TikTok / Instagram | Optional. `@handle` or `https` URL on that network. |

Existing pages may keep a blank email. Existing duplicate names stay until rename. A later rename on owner settings, page admins, or the admin editor still refuses a taken name. Account export includes the new page contact fields.

## Target group wizard

Reuse the page wizard engine and the same full-screen chrome. Replace `CreateGroupForm`. Directory Create a group goes to the first step.

Generalize the shell before group routes. Build the step list from the chosen category and key statuses by step id. Back may change category. Team → general drops the rank step. General → team adds the rank step.

| Step | Fields | Required | Notes |
| --- | --- | --- | --- |
| 0 | Type / category | yes | Cards from the admin group catalog. Auto-advance. |
| 1 | Name, description | name | Creates the draft group. Unique name by application check. Verified email and `groupDraftsPerUser`. |
| 2 | Cover image | no | Same Media picker / frame as the group wall. No group avatar. |
| 3 | Join visibility | yes | `open` \| `closed` \| `invite`, default pack `defaultGroupJoinRule`. G1 does not offer moderation. |
| 4 | Ranks and ACL | team / association | After G3. General skips this step. |
| last | Create or Save draft | — | General activates. Until G3, team and association Save draft and stay draft. After G3, rank step then Create activates. |

Join-form id leaves create. After create, a closed group sets `formDefinitionId` on the group tools pane.

Persist: additive `status` `draft` \| `active` on `sf_social_groups`. A draft is refused on every read and write except owner or Social staff resume. `/feed/groups` lists the owner’s drafts. Existing groups migrate as `active`. A later rename still refuses a taken name.

Slug: draft slug is the group id. Activate slugifies the current name. If that slug is empty or taken, keep the group id.

Routes: `/feed/groups/new`, `/feed/groups/new/[step]`, `/feed/groups/d/[id]/[step]`. Page key stays `feed`.

## Group moderation

G2 adds these values. They are wall-post policy, not join visibility and not the pack-wide hold-for-review switch.

| Value | Who may post | What members see |
| --- | --- | --- |
| `not_moderated` | Any active member | Post is on the wall at once. |
| `moderated` | Any active member | Post is held. Owner, admin, a rank with Moderate, and Social staff approve or reject. Author sees their held post. Other members do not. No comments until approval. |
| `admins_only` | Owner and admin | Members and ranks read the wall and cannot post. |

Do **not** reuse `pendingReview` for the group hold. Add a group-scoped hold. Author, group moderators, and Social staff may read a held post. While the hold is set, refuse an audience change. Reject uses a group-moderator hide that group moderators can restore.

## Team ranks and ACL

Seed six ranks: Co-founder, Officer, Veteran, Member, Recruit, Honorary member. Founder is the owner label only. There is no Founder rank row.

Max 10 ranks. Recruit is keyed by a seed id. Set rank checks both the rank being assigned and the target’s current rank. No self-assignment. Existing `canManageMembers` ranks get Recruit and Remove member. Owner and admin may remove a member from a general group. Transfer and delete stay owner-only. Staff bypass stays additive on every group tool this plan touches.

Default checks match the working plan.

## Slices

```text
W0 wall read-check (done)
  └─ P1 page slides + contact columns + unique page names (done)
       └─ P2 page About / owner settings / admin editor show contact (done)
G1 group wizard chrome + draft status + unique names + steps through visibility (done)
  └─ G2 wall policy not_moderated / moderated / admins_only (done)
       └─ G3 six ranks, max 10, new ACL flags, wizard rank step (done)
            └─ G4 after-create rank, moderation, and join-form editors (done)
```

Slice success and failure paths are in [social-page-group-wizard-plan](./social-page-group-wizard-plan.md).

## Out of this plan

- Page handle claim stays on About after publish.
- Group handles.
- Group avatar.
- CMS Pages, organizations, Chat, Notifications.
- Pack-wide hold-for-review stays a Social settings switch.
- Page and group ban lists.
- Field-level contact view access.
- ASN 1.0 must-have close (A2, B2, B3, B4, C1).

## Code map

| Area | Path |
| --- | --- |
| Page wizard slides | `packages/module-social/src/wizard/page-steps.tsx`, `page-step-schemas.ts` |
| Wizard engine | `packages/module-social/src/wizard/WizardShell.tsx`, `state.ts`, `paths.ts`, `persist.ts` |
| Page drafts / publish | `packages/module-social/src/pages.ts`, `pages-store.ts` |
| Page schema | `src/modules/social/schema.ts` `sf_social_pages` |
| Group create form | `packages/module-social/src/public/GroupActions.tsx` `CreateGroupForm` |
| Group store / wall | `packages/module-social/src/groups.ts`, `groups-store.ts` |
| Group and page wall pages | `packages/module-social/src/public/SocialGroupPage.tsx`, `SocialPagePage.tsx` |
| Ranks / ACL | `packages/module-social/src/group-tools.ts` |
| Group schema | `src/modules/social/schema.ts` `sf_social_groups`, `sf_social_group_ranks` |
| Post read check | `packages/module-social/src/posts.ts` `canViewPost` |
| Feed SQL | `packages/module-social/src/feed-store.ts` |
| Media serve | `packages/module-social/src/media-serve-store.ts` |
| Albums | `packages/module-social/src/albums.ts` `canManageAlbumOwner` |
| Manifest / routes | `src/modules/social/manifest.ts` |

## Checks every slice

`npm run lint`, the named unit tests registered in `test:unit`, `npm run check:atomic` when schema, manifest routes, or a public door changes, and `npm run check:docs` when this plan or the live map changes. Do not weaken a check to pass it.
