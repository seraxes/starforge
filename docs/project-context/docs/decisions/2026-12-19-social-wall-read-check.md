---
kind: decision
last_verified: 2026-12-19
---
# Decision: Social group and page walls use canViewPost

**Date:** 2026-12-19

**Decision:** Group walls and page walls apply the same post read check as the home feed. `listGroupWallPosts` and `listPageWallPosts` may load candidate rows, but the wall renders only posts that pass `canViewPost`. A held post (`pendingReview`), a staff-hidden post, a post by a blocked author, and a post by a hidden author stay off the wall for viewers the feed already denies. The author still sees their own held post. Social staff keep the existing private-read grant. This slice lands before the page-wizard contact work.

**Status:** accepted

**Supersedes:** —

**Constraint (one sentence an agent can follow):** A group wall and a page wall show a post only when `canViewPost` allows that viewer; do not list wall posts without that check.

**Consequences:**

- The wall loaders or the wall pages filter with `canViewPost`. A badge on a post the viewer should not see is not enough.
- Permalink, home-feed SQL, and media serve already use `canViewPost`. Walls join that same rule.
- Page and group ban lists stay later work. Site-wide Social ban (`bannedAt`) and member block stay as they are.
- This slice does not add the group-scoped hold. That hold lands with group wall policy.

**Verification:** Wall tests that a held, staff-hidden, blocked-author, or hidden-author post is absent for a member or liker who is not the author and not Social staff; the author still sees their held post. `npm run lint` and the named tests on `test:unit`.

**Files to update:**

- Rule: (none — `canViewPost` is already the post read check)
- Live map: [architecture-current](../architecture-current.md)
- Owner README: `src/modules/social/README.md`
