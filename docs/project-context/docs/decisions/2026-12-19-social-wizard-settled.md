---
kind: decision
last_verified: 2026-12-19
---
# Decision: Social page and group wizard settled choices

**Date:** 2026-12-19

**Decision:** After the wall read-check slice, Social finishes the page wizard and adds a group wizard on the existing wizard engine. Page contact lives on `sf_social_pages`. Page and group names are unique after trim, ignoring case, from the moment a draft is named. Group create stays on page key `feed` with no `group-wizard` nav view. Team and association drafts stay draft until the rank step. Ranks seed six rows; Founder is the owner label only. Group hold is separate from staff `pendingReview`. Delete and transfer stay owner-only. Staff bypass stays additive on every group tool this work touches.

**Status:** accepted

**Supersedes:** the clause in [2026-12-15-social-page-wizard-layout-view](./2026-12-15-social-page-wizard-layout-view.md) that left group create as a form on `/feed/groups`. Group create moves to `/feed/groups/new` and stays on page key `feed`. No `group-wizard` nav view.

**Constraint (one sentence an agent can follow):** Build the settled wizard plan in [social-page-group-wizard-plan](../social-page-group-wizard-plan.md): wall read-check first, then page contact, then the group wizard; unique names from draft naming; six ranks; Founder is the owner label; staff bypass stays additive.

**Consequences:**

- Page publish refuses a blank name, a taken name, a blank or invalid email, and any invalid optional contact value, using the shared schema. Email is a trimmed address with exactly one `@`, a non-empty local part, and a domain that contains a dot. Telephone and WhatsApp phone use a format check.
- Anyone who can open About sees set contact fields. Owner, page admins, and Social staff may edit contact. Field-level view access stays later.
- Unique names are an application check after trim, ignoring case. Do not add a unique index. Existing duplicate page or group names stay until an owner or staff renames one. A save that keeps a row’s own current name is allowed. A new draft, or a rename to a different name, cannot take a name already used by another draft or live row of that kind.
- Group drafts require a verified email and pack `groupDraftsPerUser` (default 5). Staff do not skip that cap. `/feed/groups` lists the owner’s drafts. A draft group is refused on every read and write except owner or Social staff resume.
- G1 stores join visibility and keeps wall policy at `not_moderated`. `moderated` and `admins_only` land in the wall-policy slice. Until G3, a team or association last action is Save draft and does not activate.
- A group-held post cannot change audience until the hold is cleared. Reject hides it with a group-moderator hide that group moderators can restore. No comments on a held post until approval.
- Seed ranks: Co-founder, Officer, Veteran, Member, Recruit, Honorary member. Recruit is keyed by a seed id. Set rank requires the target’s current rank to be in the actor’s allowed set. No self-assignment.
- An existing `canManageMembers` rank gets both Recruit and Remove member. Owner and admin may remove a member from a general group.
- Page and group ban lists stay later work.
- The shipped page draft resume route is `/feed/pages/d/[id]/[step]`. `/feed/pages/d/[id]` is not a manifest route.

**Verification:** The slice tests named in [social-page-group-wizard-plan](../social-page-group-wizard-plan.md). `npm run check:atomic` when schema, manifest routes, or a public door changes.

**Files to update:**

- Rule: (none — staff bypass already covers additive admin actions)
- Live map: [architecture-current](../architecture-current.md)
- Owner README: `src/modules/social/README.md`
