---
kind: decision
last_verified: 2026-12-23
---
# Decision: Social media access

**Date:** 2026-12-23

**Decision:** Social media serve fails closed. When Social is off, a file bound to private Social content is blocked; a file from a public post and an unbound file still load. Errors deny. If the Social door is missing, deny only files that Media marks as Social uploads. Member albums are friends-only for both the album and its photos. Stories follow Facebook’s default Friends audience: the story page and the story file are friends-only. A photo on a visible public post keeps working when the same file is also in an album or a story; it stays public only while a visible public post uses it. If that post is deleted, hidden, or narrowed, the narrower audience applies. Attaching a file to a wider audience than the file allows stays refused.

**Status:** accepted

**Supersedes:** the serve standing in [2026-11-22-media-access-model](./2026-11-22-media-access-model.md) that treated Social off, a missing door, or a gate error as unrestricted allow. Attach refuse (`audience_too_wide`) stays.

**Constraint (one sentence an agent can follow):** Serve a Social-bound file only when the current binds allow that viewer; Social off still blocks private Social binds; errors deny; a missing Social door denies only Media rows marked as Social uploads; a public-post photo stays public only while a visible public post uses it; a story page and its file are friends-only.

**Consequences:**

- Serve is in tree. Bind lookup runs first in `decideSocialMediaServeAccess`. Unbound files load. Social off loads a visible public-post file and 404s friends-only / only_me / album / story / group-document binds for a stranger. A thrown gate 404s. A missing Social door 404s only files Media marks as Social uploads (`social-post`, `social-story`, `social-album-cover`, `social-album-item`, `social-group-cover`, `social-group-document`, `social-page-avatar`, `social-page-cover`, and any other `social-` context); CMS/library files still load. Guest pack-settings failure no longer forces `guestCanReadPublic` true in `resolveServeViewContext`.
- `mediaBindIsRestricted` reads audience, `groupId`, `pageId`, `pendingReview`, `staffHidden`, `groupHold`, and `groupModeratorHidden`. A held, hidden, or page-only file a viewer may read is restricted and does not receive public `Cache-Control` (A7 in tree).
- Member album pages use `canViewAlbum` → friends-only (plus `canInteract` for block / hidden / banned). Album file serve uses `albumOwnerMediaAccess` → `friends`. The album and its photos agree (D5 albums in tree). Story pages use `canViewStory` → friends-only (plus `canInteract` for block / hidden / banned). Story file serve uses `storyMediaAccess` → `friends`. The story page and its file agree (D5 stories in tree). Facebook’s per-story Public / Custom picker is not in this slice.
- Photo reuse is in tree (D6). `pickSocialMediaServeOwner` keeps a visible public post public even when the same file is also in an album or a story. After that post is deleted, hidden, or narrowed, the narrower bind applies.
- Attach still refuses a wider post audience than the file (`decidePostAttachments` / `decideSetPostAudience` → `audience_too_wide`). That refuse stays.
- Implementation order lives in [social-gap-closure-plan](../social-gap-closure-plan.md) steps 1 and 8. Serve, cache, photo reuse, member-album audience, and story audience are in tree.

**Verification:** `packages/module-social/src/media-serve-store.ts`, `packages/module-social/src/posts.ts` (`mediaBindIsRestricted`, `pickSocialMediaServeOwner`, `albumOwnerMediaAccess`, `storyMediaAccess`), `packages/module-social/src/stories.ts` (`canViewStory`), `src/app/api/media/social-serve-gate.ts`, `packages/module-social/src/media-serve.test.ts`, `packages/module-social/src/stories.test.ts`. A friend opens a story and loads its file. A non-friend is denied the story page and gets a file 404. A visible public post keeps a reused story photo public. Member albums and photos already deny a non-friend.

**Files to update:**

- Rule: `sf-security.mdc` law 1 — proposed wording shown to the owner; not edited in this change
- Live map: [architecture-current](../architecture-current.md) media-access rows and Social scope
- Owner README: `src/modules/social/README.md`
