---
kind: decision
last_verified: 2026-12-23
---
# Decision: Social Challenges 1.0 — full member flow; premium close after 1.0

**Date:** 2026-12-23

**Decision:** Social 1.0 builds all Challenge member functionality over the existing challenge store: create, invite (including more than one friend), accept, decline, submit an entry, like, and open the Challenge. The composer Challenge chip ships. The Watch chip stays out. Paid / premium Challenge options stay open in 1.0. After 1.0, close those premium options with subscription linking (`social.challenge.multi`).

**Status:** accepted

**Supersedes:** the open Challenges 1.0 scope question, including the paid multi-invite option, on [2026-12-23-social-1-0-scope](./2026-12-23-social-1-0-scope.md) and the live map. Challenges stay in Social 1.0 with member UI. The Watch chip stays out.

**Constraint (one sentence an agent can follow):** In Social 1.0 ship the full Challenge member flow and leave premium options open; close those options with subscription linking only after 1.0; keep the Watch chip out.

**Consequences:**

- C9 may add Challenge member actions and screens. It does not wait on a further scope decision.
- 1.0 multi-invite is part of the member flow. Do not close a second or later invite behind `social.challenge.multi`, `/plans`, or Subscriptions-off refuse in 1.0.
- The entitlement key `social.challenge.multi` stays. The later premium slice links Subscriptions and closes the premium option.
- Pack invite cap and the existing timing, like, no-share, and `social.sweep` rules stay.
- Accept and entry submit are part of 1.0 even where the store still lacks those writes. Add them on the existing challenge store. Do not redesign the contest.
- Composer Challenge chip ships. Watch chip stays out. `/feed/watch` stays the short-video layout already in tree.
- Implementation order stays [social-gap-closure-plan](../social-gap-closure-plan.md) step 12. This decision does not mark that step done.

**Verification:** Until C9 lands: no Challenge member action in `packages/module-social/src/actions.ts`; `FeedComposer` has no Challenge or Watch instrument. After C9: a member can create a Challenge, invite, accept, and submit an entry from Social UI; `allowChallenge` off refuses create; a second invite is not refused for missing `social.challenge.multi`; Watch chip is still absent.

**Files to update:**

- Rule: none — this is product scope, not a new always-apply law
- Live map: [architecture-current](../architecture-current.md) Social scope, C9, and open questions
- Owner README: `src/modules/social/README.md`
