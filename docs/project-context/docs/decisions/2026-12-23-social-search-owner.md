---
kind: decision
last_verified: 2026-12-23
---
# Decision: Social owns member search

**Date:** 2026-12-23

**Decision:** Social owns member search. `/feed` search covers people, groups, and post bodies. Results stay on `/feed`. `product:search` stays the site pack for `/search` over published pages. Social does not move that member search into the Search pack.

**Status:** accepted

**Supersedes:** the open Search-owner question on the live map, [social-module-standing](../social-module-standing.md), and [social-gap-closure-plan](../social-gap-closure-plan.md).

**Constraint (one sentence an agent can follow):** Keep Social member search on `/feed` for people, groups, and post bodies; keep `product:search` on `/search` over published pages.

**Consequences:**

- Social `/feed` search (`feed-search.ts`, `SocialHomeFeedPage`, particle `social-search`) stays in Social. A post hit still requires `canViewPost`. Results stay on `/feed`.
- Enabling Social does not enable `product:search`. Social does not list `product:search` on `requires` or `optionalRequires` for this search.
- `product:search` keeps `/search` and the `search` particle over published page title, slug, and meta. It does not index Social people, groups, or posts.
- Do not add a second Social index engine, and do not send `/feed` member search to `/search`.

**Verification:** `packages/module-social/src/feed-search.ts` and `packages/module-social/src/public/SocialHomeFeedPage.tsx` search people, groups, and post bodies on `/feed`. `src/modules/social/manifest.ts` does not list `product:search`. `src/modules/search/README.md` owns `/search` over published pages.

**Files to update:**

- Rule: none — this is pack ownership, not a new always-apply law
- Live map: [architecture-current](../architecture-current.md) Social search owner and the open Search question
- Owner README: `src/modules/social/README.md`, `src/modules/search/README.md`
