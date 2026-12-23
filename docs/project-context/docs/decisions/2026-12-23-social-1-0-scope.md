---
kind: decision
last_verified: 2026-12-23
---
# Decision: Social 1.0 scope — Challenges, story replies, story reactions

**Date:** 2026-12-23

**Decision:** Challenges are in Social 1.0 scope before cutover, with member UI. This reverses the live-map line that kept the composer Challenge chip out. The Watch chip stays out. Story replies and story reactions must work before cutover. Story replies go through Chat. Story reactions stay in Social.

**Status:** accepted

**Supersedes:** the live-map Active-lane line that kept the composer Challenge chip out of Social polish. The Watch chip line stays.

**Constraint (one sentence an agent can follow):** Ship Challenge member actions and UI, and working story replies through Chat plus story reactions in Social, before Social cutover; leave the Watch chip out.

**Consequences:**

- Decided, not implemented. Challenge backend is in tree (`createChallenge`, `inviteToChallengeNotifying`, `createChallengeInDb`, `inviteToChallengeInDb`, `sf_social_challenges` / entries / likes). `packages/module-social/src/actions.ts` has no Challenge member action. `FeedComposer` instruments are photo, link, vote, and place.
- Story replies and story reactions: [2026-12-23-social-chat-story-replies](./2026-12-23-social-chat-story-replies.md). Social calls Chat through `optionalRequires` `product:chat` and `loadModuleDoor('chat-api-server')`. Chat off hides the reply box and keeps reactions.
- Challenges 1.0 member scope, including leaving paid multi-invite open until after 1.0: [2026-12-23-social-challenge-1-0](./2026-12-23-social-challenge-1-0.md).
- Watch chip stays out of the composer. `/feed/watch` stays the short-video layout already in tree.
- Implementation order lives in [social-gap-closure-plan](../social-gap-closure-plan.md) steps 11 and 12. This decision does not mark those steps done.

**Verification:** Until Challenge UI matches: no `createChallengeAction` (or sibling) in `packages/module-social/src/actions.ts`; `FeedComposer` has no Challenge or Watch instrument. After Challenge implementation: a member can create and run a Challenge from Social UI. Story replies and reactions: [2026-12-23-social-chat-story-replies](./2026-12-23-social-chat-story-replies.md).

**Files to update:**

- Rule: none — this is product scope, not a new always-apply law
- Live map: [architecture-current](../architecture-current.md) Social scope and cutover blockers
- Owner README: `src/modules/social/README.md`
