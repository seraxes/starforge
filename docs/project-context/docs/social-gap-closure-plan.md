---
kind: plan
last_verified: 2026-12-23
---
# Social gap-closure plan

Read-only audit of `@seraxes/module-social` on 2026-12-23. The owner accepted the findings and priorities. [architecture-current](./architecture-current.md) wins. This plan does not mark any step done.

`S/` = `packages/module-social/src/`.

Accepted law: [2026-12-23-social-media-access](./decisions/2026-12-23-social-media-access.md), [2026-12-23-social-1-0-scope](./decisions/2026-12-23-social-1-0-scope.md), [2026-12-23-social-challenge-1-0](./decisions/2026-12-23-social-challenge-1-0.md). Attach refuse stays [2026-11-22-media-access-model](./decisions/2026-11-22-media-access-model.md). Staff private-read stays [2026-11-22-staff-bypass-limits](./decisions/2026-11-22-staff-bypass-limits.md).

One slice is one chat. Unfixed items stay **decided, not implemented** or **open**. P0 and P1 items below are cutover blockers. P2 and P3 stay after those blockers unless a later decision moves them.

Open questions (do not decide in a slice):

- Story replies when Chat is off. Recommendation only: hide the reply box, keep reactions.
- How Social calls Chat (module boundary; needs its own decision before step 11).
- Search: Social’s own search or the Search pack.

## Slice order

```text
 1 A1 P0 + A7 P1 media gate / cache
 2 A2 P0 link preview SSRF
 3 D1 P1 album action argument order
 4 A3 P1 + A5 P1 + A6 P1 share / engagement / rejected group audience
 5 A4 P1 write-gate bypass
 6 B1 P1 + D2 P1 reports
 7 B2 P1 + B3 P1 friends and groups leave / decline
 8 D6 P1 + D5 P2 photo reuse and album/story audiences
 9 D3 P1 comment / reaction / mention notifications
10 C1 P1 poll results and own vote
11 D4 P1 story replies and reactions
12 C9 P1 Challenge member UI
13 P2 A8 E1 E4 C8
14 P2 C2 C3 C6 C7 B4
15 P2 C4 E2 C5
16 P2 D7 announcement mail recipients (unverified)
17 P3 D8 E3 E5 F1
```

---

### 1. A1 P0 media gate fails open; A7 P1 held or page-only media gets public caching

**Status:** decided, not implemented ([2026-12-23-social-media-access](./decisions/2026-12-23-social-media-access.md)).

**Files:** `S/media-serve-store.ts` (`decideSocialMediaServeAccess`, `findNarrowestSocialMediaBind`, `resolveServeViewContext`); `S/posts.ts` (`mediaBindIsRestricted`, `canViewBoundMedia`, `canViewPost`); `src/app/api/media/social-serve-gate.ts` (`gateSocialMediaServe`); `src/app/api/media/[id]/route.ts`; `src/app/api/media/file/[...key]/route.ts`; `src/core/media/file-bytes.ts` (`Cache-Control` from `restricted`).

**Gap:** Social off, a missing `decideSocialMediaServeAccess`, and a thrown gate all return `{ allow: true, restricted: false }`. Guest pack-settings failure sets `guestCanReadPublic` true. `mediaBindIsRestricted` ignores `pageId`, `pendingReview`, `staffHidden`, `groupHold`, and `groupModeratorHidden`, so an allowed held or page-only file can be served with public cache.

**Acceptance:** Social off still loads unbound files and files whose only Social bind is a visible public post; private Social binds 404. Missing door and thrown gate 404. Held, staff-hidden, group-held, and page-only files that a viewer may read are `restricted: true` (no public cache). Attach `audience_too_wide` stays.

**Dependencies:** none.

**Success test:** Social off + friends-only bind → deny for a stranger; Social off + unbound or public-post bind → allow; held or page bind that the viewer may read → `restricted: true`.

**Failure test:** missing door, thrown gate, or Social-off private bind does not return unrestricted allow.

---

### 2. A2 P0 link preview SSRF via redirects and DNS

**Status:** open.

**Files:** `S/share-links.ts` (`classifyLinkUrl`, `isPrivateOrInternalHostname`); `S/share-links-store.ts` (`fetchLinkPreview`, `createLinkPost`).

**Gap:** `classifyLinkUrl` refuses a hostname that is already a private literal or a reserved local name. `fetchLinkPreview` uses `redirect: 'follow'` and does not resolve DNS or re-check the final URL. A public hostname can redirect or resolve to a private address.

**Acceptance:** Preview fetch refuses a redirect or a resolved address that is private or internal. The original public URL may still save with an empty snapshot when the fetch is refused.

**Dependencies:** none.

**Success test:** a public URL whose preview host stays public returns title / description / image when the response is HTML.

**Failure test:** a URL that redirects to a private address, or a hostname that resolves to a private address, does not fetch that address.

---

### 3. D1 P1 group/page albums: swapped `(userId, ownerId)` arguments

**Status:** open.

**Files:** `S/actions.ts` (`createAlbumAction`, `addAlbumItemAction`); `S/groups-store.ts` (`isUserActiveGroupMember(userId, groupId)`); `S/pages-store.ts` (`isUserPageAdmin(userId, pageId)`); `S/albums-store.ts` (`albumVisibleToViewer` already calls `isUserActiveGroupMember(viewer, album.ownerId)` and `isUserPageAdmin(viewer, album.ownerId)`).

**Gap:** Create and add call `isUserActiveGroupMember(ownerId, gate.userId)` and `isUserPageAdmin(ownerId, gate.userId)`. The helpers take `(userId, groupId)` / `(userId, pageId)`.

**Acceptance:** Group album create and add succeed for an active member and fail for a non-member. Page album create and add succeed for a page admin and fail for a liker. Action-level tests cover both orders.

**Dependencies:** none.

**Success test:** active group member creates a group album; page admin adds a file to a page album.

**Failure test:** swapped ids no longer treat the group or page id as the user id; a non-member or non-admin is refused.

---

### 4. A3 P1 private shares listed to everyone; A5 P1 blocked/hidden members visible in comments, reactions, and shares; A6 P1 rejected group post can go public

**Status:** open.

**Files:** `S/share-links-store.ts` (`listShareEngagementByTargetIds` — comment: does not apply per-viewer `canViewPost`); `S/public/FeedPostList.tsx` (loads comments, `listFeedReactions`, share engagement; filters staff-hidden comments only); `S/comments-store.ts` (`listCommentsForPosts`); `S/reactions-store.ts` (`listFeedReactions`); `S/posts.ts` (`decideSetPostAudience` refuses `groupHold`, does not refuse `groupModeratorHidden`); `S/posts-store.ts` (`setPostAudience`); `S/actions.ts` (`setPostAudienceAction`).

**Gap:** Share engagement lists every non-held share of a target, including a private share. Comment, reaction, and share lists do not omit a blocked or hidden member. A rejected group post (`groupModeratorHidden`) can change audience, including to public.

**Acceptance:** A viewer sees a share, comment author, reactor, or sharer only when that row’s audience and block / hidden rules allow it. A `groupModeratorHidden` post cannot widen audience.

**Dependencies:** none.

**Success test:** a public share appears in the sharer list for a viewer who can see the original; a friends-only comment from a friend appears.

**Failure test:** a private share is absent for a stranger; a blocked or hidden member is absent from comments, reactions, and shares; `setPostAudience` on a rejected group post to `public` is refused.

---

### 5. A4 P1 blocked words, bans, comment length, and group cap bypassed on some writes

**Status:** open.

**Files:** `S/posts-store.ts` (`createPost` passes `blockedWords`; `editPost` does not); `S/posts.ts` (`decideEditPost` has no blocked-word or ban check); `S/comments-store.ts` (`createComment` checks length and blocked words; `editComment` / `decideEditComment` do not); `S/groups-store.ts` (`createGroupWallPostInDb` does not pass `blockedWords`; `joinGroup` checks `maxGroupMembers`; `acceptGroupInvite` does not); `S/pages-store.ts` (`createPageWallPostInDb` does not pass `blockedWords`); `S/share-links.ts` (`decideCreateLinkPost` / `decideCreateSharePost` check ban, not blocked words); `S/actions.ts` (`editPostAction`, `editCommentAction`, `createGroupWallPostAction`, `createPageWallPostAction`, `createSharePostAction`, `acceptGroupInviteAction`).

**Gap:** Create of a home text post checks blocked words and ban. Edit post, edit comment, group wall, page wall, link, and share skip blocked words. Comment edit skips length. `acceptGroupInvite` skips `maxGroupMembers`.

**Acceptance:** Those writes refuse a blocked word, a banned actor where create already refuses, a comment over `commentLengthLimit`, and an invite accept that would pass `maxGroupMembers`.

**Dependencies:** none.

**Success test:** a clean edit, wall post, share note, and invite accept under the cap succeed.

**Failure test:** a blocked word on edit or wall create is refused; an over-length comment edit is refused; invite accept at the cap returns `member_cap`.

---

### 6. B1 P1 no post/comment report action or UI; D2 P1 Hide on story/member reports changes nothing, and post hide is not transactional

**Status:** open.

**Files:** `S/reports-store.ts` (`createReport`, `createStoryReport`, `createMemberReport`, `resolveReport`); `S/actions.ts` (`reportStoryAction`, `reportMemberAction`, `resolveSocialReportAction` — no post/comment report action); `S/public/SocialOptionsMenu.tsx` (Hide / Mute / Block; no Report); `src/modules/social/schema.ts` (`sf_social_reports.postId` nullable); `src/modules/social/admin/SocialReportsPage.tsx`.

**Gap:** Store `createReport` exists. No member action or post/comment Report control. Story and member reports store `postId` null. `resolveReport` hides only when `next.postId` is set, so Hide on a story or member report closes the row and changes no content. Report status update and post hide are separate writes, not one transaction.

**Acceptance:** A member can report a post or a comment they can see. Hide on a story report hides or deletes that story by the accepted moderation rule. Hide on a member report applies the accepted member action. Resolve + hide is one transaction. Story and member rows stay valid with null `postId`.

**Dependencies:** none.

**Success test:** report a visible post; resolve Hide staff-hides that post; story Hide changes the story.

**Failure test:** report of a post the viewer cannot see is refused; Hide on a story report with null `postId` does not no-op; a failed hide rolls back the resolve.

---

### 7. B2 P1 no unfriend, cancel request, or unblock; B3 P1 no leave group or decline invite

**Status:** open.

**Files:** `S/friends-store.ts` (`cancelFriendship`, `unfriend`, `unblockUser`); `S/api.server.ts` (exports those store functions); `S/actions.ts` (`requestFriendAction`, `acceptFriendAction`, `declineFriendAction`, `blockUserAction` — no unfriend / cancel / unblock action); `S/public/PeopleActions.tsx` (request / accept / decline only); `S/actions.ts` (`joinGroupAction`, `acceptGroupInviteAction` — no leave or decline-invite action). No `leaveGroup` / `declineGroupInvite` in `S/`.

**Gap:** Friend cancel, unfriend, and unblock exist on the store and server door. Member actions and UI do not. Group leave and invite decline have neither store helpers under those names nor member actions.

**Acceptance:** A member can cancel an outgoing request, unfriend, and clear their own block. A member can leave a group and decline an invite. Staff bypass stays additive.

**Dependencies:** none.

**Success test:** unfriend removes the accepted pair; leave removes active membership; decline invite clears the invite row.

**Failure test:** unfriend of a blocked pair is refused; leave by a non-member is refused; decline with no invite is refused.

---

### 8. D6 P1 photo reuse breaks public posts; D5 P2 album/story page and file audiences disagree

**Status:** D6 decided, not implemented. D5 open (P2; album friends-only is decided in the media-access decision).

**Files:** `S/media-serve-store.ts` (`findNarrowestSocialMediaBind`, `narrowerBoundMediaOwner`); `S/posts.ts` (`albumOwnerMediaAccess`, `storyMediaAccess`, `canViewPost`); `S/albums.ts` (`canViewAlbum` — member albums use `canInteract`); `S/stories.ts` (`canViewStory` — `canInteract`); `S/public/SocialMemberAlbumsSection.tsx`.

**Gap:** Serve keeps the narrower bind, so a public-post photo also in an album or story is served as friends. Member album pages allow any `canInteract` viewer; album files serve as friends. Story pages use `canInteract`; story files serve as friends.

**Acceptance:** A visible public post keeps its photo public even when the same file is in an album or story. After that post is deleted, hidden, or narrowed, the narrower audience applies. Member albums and their photos are friends-only. Story page and story file audiences match the accepted rule from step 8’s implementation (page vs file must agree).

**Dependencies:** step 1 (serve gate). Photo-reuse law is the 2026-12-23 media-access decision.

**Success test:** stranger loads a public-post photo that is also in the author’s album; a friend opens a member album and its photo.

**Failure test:** after the public post is deleted or narrowed, the stranger is denied; a non-friend is denied the member album and its photo.

---

### 9. D3 P1 no notifications for comments, reactions, or mentions

**Status:** open.

**Files:** `S/mentions-tags-saves-store.ts` (`syncPostMentionsFromBody` builds `notifyUserIds` and only calls optional `onNotify`); `S/stories-store.ts` (story mention notify is a no-op comment: no notifications pack yet); `S/email.ts` (friend request already calls `recordNotificationThroughDoor`); `packages/module-notifications/src/api.server.ts` (`recordNotificationThroughDoor`); `src/modules/notifications/manifest.ts` (`requires` Social, `defaultEnabled: false`). Social `optionalRequires` does not list Notifications.

**Gap:** Comment and reaction writes do not record a notification. Mention notify lists ids and does not call the Notifications door. Friend-request mail already does.

**Acceptance:** A comment, a reaction, and a mention record a Notifications row when that pack is on. Pack off soft-fails and does not roll back the Social write. Cross-pack call stays on the Notifications door. Adding Notifications to Social `optionalRequires` is a boundary change — ask before that manifest edit.

**Dependencies:** Notifications pack in tree. Boundary ask if `optionalRequires` changes.

**Success test:** comment on another member’s post records one notification for the author when Notifications is on.

**Failure test:** Notifications off or thrown door leaves the comment saved and writes no Social notification table.

---

### 10. C1 P1 poll results and own vote not shown

**Status:** open.

**Files:** `S/public/FeedPostList.tsx` (`pollVotesByPostId` optional; callers do not pass it); `S/public/PollPostActions.tsx` (shows `(your vote)` only when `viewerOptionId` is set; no tallies); `S/polls-checkin-store.ts` (`findPollVote`, `votePoll`); feed pages that mount `FeedPostList`.

**Gap:** Vote save works. The card never receives the viewer’s option, and it never shows counts.

**Acceptance:** After a vote, the card shows the viewer’s option. Results show counts the accepted poll rule allows (open vs closed stays as the product already labels Close poll).

**Dependencies:** none.

**Success test:** voter sees their option and the counts.

**Failure test:** a viewer who cannot see the post does not receive vote rows; a closed poll still refuses a new vote.

---

### 11. D4 P1 story replies and reactions save nothing

**Status:** decided, not implemented ([2026-12-23-social-1-0-scope](./decisions/2026-12-23-social-1-0-scope.md)). Blocked on the open Chat-call decision.

**Files:** `S/public/StoryScreen.tsx` (reply form `preventDefault`; reactions `setPickedByStory` only); `packages/module-chat/src/api.server.ts` (`openOrCreateDm`, `sendMessage`); `S/reactions-store.ts` (post/comment reactions).

**Gap:** Reply and reaction chrome is on the story frame. Neither writes.

**Acceptance:** A story reply goes through Chat. A story reaction writes a Social reaction. Chat-off behavior stays open until decided.

**Dependencies:** own decision on how Social calls Chat. Step 11 does not start before that decision.

**Success test:** reply creates or appends a Chat message; reaction writes `sf_social_reactions` (or the accepted story target).

**Failure test:** reply does not store a Social comment as a substitute for Chat; a blocked member cannot react.

---

### 12. C9 P1 Challenges have no member actions or UI

**Status:** decided, not implemented ([2026-12-23-social-1-0-scope](./decisions/2026-12-23-social-1-0-scope.md), [2026-12-23-social-challenge-1-0](./decisions/2026-12-23-social-challenge-1-0.md)).

**Files:** `S/api.server.ts` (`createChallenge`, `inviteToChallengeNotifying`); `S/challenge-store.ts`; `S/challenge.ts`; `S/actions.ts` (no Challenge member action); `S/public/FeedComposer.tsx` (photo, link, vote, place only). Watch chip stays out.

**Gap:** Backend and admin challenge settings exist. Members have no create / invite / accept / entry UI.

**Acceptance:** A member can create a Challenge, invite (including more than one friend), accept, and submit an entry from Social UI. 1.0 leaves premium multi-invite open; subscription linking that closes it is after 1.0. Composer Challenge chip ships. Watch chip stays out.

**Dependencies:** [2026-12-23-social-challenge-1-0](./decisions/2026-12-23-social-challenge-1-0.md).

**Success test:** member creates a Challenge post and the challenged friend can open it.

**Failure test:** Challenge off (`allowChallenge`) refuses create; Watch chip is still absent.

---

### 13. P2: A8 orphaned rows after deletes; E1 missing rate limits; E4 missing action/database tests; C8 staff access gaps

**Status:** open.

**Files:** `S/posts-store.ts` (`deletePost` keeps report rows; cascades comments, reactions, media, activity, tags, mentions, saves, poll votes, hides, shares); `S/stories-store.ts` (`deleteStory` drops views and mentions, not `sf_social_reports`); `S/actions.ts` (many member writes skip `socialWriteRateLimited`, including `editPostAction`, `deletePostAction`, `setPostAudienceAction`, `editCommentAction`, `acceptFriendAction`, `blockUserAction`, `joinGroupAction`, `acceptGroupInviteAction`, `likePageAction`, `reportStoryAction`, `savePostAction`); `S/rate-limit.test.ts` (helper only); `S/posts.ts` (`canViewPost` page posts: liker or page admin, no `canManagePosts`); staff grant `S/staff-grant.ts`.

**Gap:** Story delete can leave story reports. Several member writes skip the Social write limiter. Action and database tests are thin next to memory tests. Staff private-read stops at page posts.

**Acceptance:** Deletes leave no unintended orphans (report-keep on post delete stays unless a later decision changes it). Named member writes call the limiter. New action/database tests cover the writes this step touches. Staff page-post private-read follows a live-map decision — do not invent a narrower or wider staff gate here without that decision.

**Dependencies:** steps 1–12 first (cutover blockers).

**Success test:** a limited write under the cap succeeds; staff who are page admin still read a page post.

**Failure test:** write past the cap is refused; story delete does not leave an open story report unless the keep rule is explicit.

---

### 14. P2: C2 Save control and state; C3 group moderator Hide; C6 tags/mentions on other post kinds; C7 album thumbnails; B4 removal tools

**Status:** open.

**Files:** `S/public/FeedPostList.tsx` (`showSave` default false); `S/public/SocialHomeFeedPage.tsx` (does not pass `showSave`); `S/public/SocialTagFeedPage.tsx` and `SocialSavedPage.tsx` (pass `showSave`); `S/actions.ts` (`savePostAction`, `hideGroupWallPostAction`); `S/posts-store.ts` (`syncPostMentionsAndTags` on `createPost` / `editPost`); `S/groups-store.ts` (`createGroupWallPostInDb` does not sync mentions/tags); `S/public/AlbumActions.tsx` (`AlbumList` prints media ids, cover as a text link); `S/actions.ts` (no album delete / remove-item action).

**Gap:** Home feed has no Save control. Group moderator Hide action exists and has no UI (`hideGroupWallPostAction` is unused from public components). Group and page wall create skip mention/tag sync. Album list has no thumbnails. Album item/album removal actions are missing.

**Acceptance:** Home feed Save matches tag/saved. Group moderator Hide is on the wall. Wall posts sync mentions and tags. Album list shows thumbnails. Member removal tools named in this step exist.

**Dependencies:** step 13 optional; not a cutover blocker.

**Success test:** save from home feed; moderator hide removes the post from the wall for other members; album tile shows an image.

**Failure test:** save of a post the viewer cannot see is refused; a non-moderator cannot group-hide.

---

### 15. P2: C4 pagination; E2 repeated queries; C5 search coverage

**Status:** open. Home `/feed` already pages with `before` / `beforeId` (`SocialHomeFeedPage`). C4 is the remaining lists, not a claim that home feed has no cursor.

**Files:** `S/public/SocialHomeFeedPage.tsx` (cursor + older link); `S/people-store.ts` (`listPeopleDirectory` default limit 100); `S/feed-search.ts` (`selectFeedSearchHits` — post body and group name); `S/public/FeedPostList.tsx` (comments, reactions, shares, personas per page); Search pack `src/modules/search/manifest.ts` (`/search` over published pages).

**Gap:** Some Social lists still load one window. Feed card load repeats queries. Social search covers people, groups, and post bodies on `/feed`; whether Social search or the Search pack owns member search stays open.

**Acceptance:** Named lists page. Repeated per-card queries collapse where this step touches them. Search coverage follows the still-open Search decision — do not pick Social vs Search pack in this slice.

**Dependencies:** Search open question.

**Success test:** a second page of the named list returns the next visible rows.

**Failure test:** a viewer does not receive a row `canViewPost` denies on page two.

---

### 16. P2: D7 verify who receives group announcement mail (unverified)

**Status:** open. Recipients are unverified.

**Files:** `S/groups-store.ts` (`announceGroupPostNotifying`); `S/email.ts` (`emitGroupAnnouncedEmail` payload `groupId`, `postId`, `actorUserId`); `src/modules/email-manager/triggers.ts` (`product:social/group.announced`).

**Gap:** Social emits the trigger. This plan did not verify which addresses Email Manager sends to.

**Acceptance:** Document the actual recipient rule from Email Manager + Social, then fix only if that rule is wrong. Do not invent a recipient list in this docs slice.

**Dependencies:** none beyond reading the mail rule.

**Success test:** after verification, an announcement mails the accepted audience.

**Failure test:** mail failure does not roll back the pin (already the emit contract).

---

### 17. P3: D8 silent member-report errors; E3 raw HTML fallback on save; E5 unused actions and hardcoded English; F1 final docs check

**Status:** open.

**Files:** `S/public/SocialMemberProfileBlock.tsx` (`fileMemberReport` ignores `reportMemberAction` result); `S/actions.ts` (`createTextPostAction`, `editPostAction`, `createSharePostAction`, wall composers: `sanitizeRichHtml(rawBody).trim() || rawBody.trim()`); unused `createGroupAction` (no public importer); English literals in `AlbumActions`, `PollPostActions`, `SocialOptionsMenu`; owner README, standing, live map.

**Gap:** Member report errors never reach the profile form. Empty sanitize falls back to raw HTML. Some actions and copy are unused or hardcoded English. Docs need a last check against code.

**Acceptance:** Member report errors show. Save refuses or stores only sanitized HTML. Unused actions are removed or wired. Member copy uses message packs. Docs match code. Unfixed items stay decided-not-implemented or open.

**Dependencies:** earlier steps that change the same files.

**Success test:** a refused member report shows the error; sanitized body saves.

**Failure test:** raw HTML is not stored when sanitize returns empty; `npm run check:docs` passes.

---

## Checks

Each slice: `npm run lint`, the named `test:unit` files, and `npm run check:atomic` when a manifest, schema, or public door changes. Do not mark a step done in this plan until that slice lands.
