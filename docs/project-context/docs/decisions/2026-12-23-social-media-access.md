---
kind: decision
last_verified: 2026-12-23
---
# Decision: Social media access

**Date:** 2026-12-23

**Decision:** Social media serve fails closed. When Social is off, a file bound to private Social content is blocked; a file from a public post and an unbound file still load. A missing Social door or a serve-gate error denies. Member albums are friends-only for both the album and its photos. A photo on a visible public post keeps working when the same file is also in an album or a story; it stays public only while a visible public post uses it. If that post is deleted, hidden, or narrowed, the narrower audience applies. Attaching a file to a wider audience than the file allows stays refused.

**Status:** accepted

**Supersedes:** the serve standing in [2026-11-22-media-access-model](./2026-11-22-media-access-model.md) that treated Social off, a missing door, or a gate error as unrestricted allow. Attach refuse (`audience_too_wide`) stays.

**Constraint (one sentence an agent can follow):** Serve a Social-bound file only when the current binds allow that viewer; Social off still blocks private Social binds; a missing door or a gate error denies; a public-post photo stays public only while a visible public post uses it.

**Consequences:**

- Decided, not implemented. Current code still allows unrestricted serve when Social is off (`decideSocialMediaServeAccess`), when `gateSocialMediaServe` finds no door, and when that gate throws. Guest pack-settings failure in `resolveServeViewContext` still sets `guestCanReadPublic` true.
- `mediaBindIsRestricted` today reads only audience and `groupId`. A held post or a page-only bind can still be marked unrestricted and receive public `Cache-Control` from `respondMediaFile`. That cache rule is decided, not implemented (audit A7).
- Member album pages use `canViewAlbum` → friends-only (plus `canInteract` for block / hidden / banned). Album file serve uses `albumOwnerMediaAccess` → `friends`. The album and its photos agree. Story pages still use `canViewStory` → `canInteract`; story files still serve as `friends`. That story alignment stays open.
- Photo reuse today keeps the narrower bind (`narrowerBoundMediaOwner`), so a public post photo that is also in an album or story is served at the narrower audience. The accepted rule keeps that photo public while a visible public post uses it. That reuse rule is decided, not implemented (audit D6).
- Attach still refuses a wider post audience than the file (`decidePostAttachments` / `decideSetPostAudience` → `audience_too_wide`). That refuse stays.
- Implementation order lives in [social-gap-closure-plan](../social-gap-closure-plan.md) steps 1 and 8. This decision does not mark those steps done.

**Verification:** Serve, cache, photo reuse, and member-album audience are in tree. `packages/module-social/src/stories.ts` (`canViewStory`) and `storyMediaAccess` still disagree. After the remaining story alignment: a story page and its file use the same audience. Member albums and photos already deny a non-friend.

**Files to update:**

- Rule: `sf-security.mdc` law 1 — proposed wording shown to the owner; not edited in this change
- Live map: [architecture-current](../architecture-current.md) media-access rows and Social scope
- Owner README: `src/modules/social/README.md`
