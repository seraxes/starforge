---
kind: decision
last_verified: 2026-12-23
---
# Decision: Social calls Chat for story replies

**Date:** 2026-12-23

**Decision:** Social lists `product:chat` on `optionalRequires` and sends a story reply through `loadModuleDoor('chat-api-server')` (`openOrCreateDm` / `sendMessage`). Social still enables with Chat off. When Chat is off, the story viewer hides the reply box and keeps reactions. Story reactions stay in Social on `sf_social_reactions` with `targetType` `story`.

**Status:** accepted

**Supersedes:** the open Chat-call and Chat-off questions on [2026-12-23-social-1-0-scope](./2026-12-23-social-1-0-scope.md) and the live map. Story replies still go through Chat; story reactions still stay in Social.

**Constraint (one sentence an agent can follow):** Call Chat only through the Chat server door after listing `product:chat` on Social `optionalRequires`; hide the story reply box when Chat is off; keep story reactions in Social.

**Consequences:**

- Enabling Social does not enable Chat.
- A story reply opens or reuses a DM with the story author and sends the reply text. Social does not store a comment as a substitute.
- Chat off, a missing Chat door, or a thrown door refuses the reply and writes nothing in Social.
- A blocked member cannot react or reply.
- The story viewer hides the reply box when Chat is off, when the viewer is signed out, and on the viewer’s own story.
- Story reactions honor the pack switch `allowReactionsOnStories`.

**Verification:** `src/modules/social/manifest.ts` lists `product:chat` on `optionalRequires`. `packages/module-social/src/story-reply-store.ts` calls `loadModuleDoor('chat-api-server')`. `StoryScreen` hides the reply form when Chat is off. A story reaction writes `sf_social_reactions`. `npm run check:atomic`.

**Files to update:**

- Rule: none — this is a pack edge, not a new always-apply law
- Live map: [architecture-current](../architecture-current.md) Social `optionalRequires`, D4, and the Chat open questions
- Owner README: `src/modules/social/README.md`
