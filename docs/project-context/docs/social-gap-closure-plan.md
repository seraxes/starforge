---
kind: plan
last_verified: 2026-12-23
---
# Social gap-closure plan

Read-only audit of `@seraxes/module-social` on 2026-12-23. The owner accepted the findings and priorities. [architecture-current](./architecture-current.md) wins. This file records which audit steps are in tree after the 2026-12-23 close against code.

`S/` = `packages/module-social/src/`.

Accepted law: [2026-12-23-social-media-access](./decisions/2026-12-23-social-media-access.md), [2026-12-23-social-1-0-scope](./decisions/2026-12-23-social-1-0-scope.md), [2026-12-23-social-challenge-1-0](./decisions/2026-12-23-social-challenge-1-0.md), [2026-12-23-social-chat-story-replies](./decisions/2026-12-23-social-chat-story-replies.md), [2026-12-23-social-search-owner](./decisions/2026-12-23-social-search-owner.md), [2026-12-23-social-group-page-reports](./decisions/2026-12-23-social-group-page-reports.md). Attach refuse stays [2026-11-22-media-access-model](./decisions/2026-11-22-media-access-model.md). Staff private-read stays [2026-11-22-staff-bypass-limits](./decisions/2026-11-22-staff-bypass-limits.md).

One slice is one chat. P0 and P1 items below were cutover blockers and are in tree. P2 A8, E1, E4, C8, C2, C3, C6, C7, B4, C4, E2, and D7 are in tree. P3 D8, E3, E5, and F1 are in tree. Group and page Report is in tree.

Left open on the live map (not decided in this close):

- `'form'` `optionalRequires` keep/drop
- Watch chip stays out
- Challenge premium close stays after 1.0

Decided since the audit:

- Story replies when Chat is off: hide the reply box, keep reactions ([2026-12-23-social-chat-story-replies](./decisions/2026-12-23-social-chat-story-replies.md)).
- How Social calls Chat: `optionalRequires` `product:chat` and `loadModuleDoor('chat-api-server')`.
- Search owner: Social keeps member search on `/feed` for people, groups, and post bodies. `product:search` stays `/search` over published pages ([2026-12-23-social-search-owner](./decisions/2026-12-23-social-search-owner.md)).
- Group and page Report: a member can report a group or page they can open; resolve Remove deletes that group or page ([2026-12-23-social-group-page-reports](./decisions/2026-12-23-social-group-page-reports.md)).

## Slice order

```text
 1 A1 P0 + A7 P1 media gate / cache                         in tree
 2 A2 P0 link preview SSRF                                  in tree
 3 D1 P1 album action argument order                        in tree
 4 A3 P1 + A5 P1 + A6 P1 share / engagement / rejected group audience  in tree
 5 A4 P1 write-gate bypass                                  in tree
 6 B1 P1 + D2 P1 reports                                    in tree
 7 B2 P1 + B3 P1 friends and groups leave / decline         in tree
 8 D6 P1 + D5 P2 photo reuse and album/story audiences      in tree
 9 D3 P1 comment / reaction / mention notifications         in tree
10 C1 P1 poll results and own vote                          in tree
11 D4 P1 story replies and reactions                        in tree
12 C9 P1 Challenge member UI                                in tree
13 P2 A8 E1 E4 C8                                           in tree
14 P2 C2 C3 C6 C7 B4                                        in tree
15 P2 C4 E2 C5                                              in tree; Search owner decided
16 P2 D7 announcement mail recipients                       in tree
17 P3 D8 E3 E5 F1                                           in tree
18 Group and page Report                                    in tree
```

---

### 1. A1 P0 media gate fails open; A7 P1 held or page-only media gets public caching

**Status:** in tree ([2026-12-23-social-media-access](./decisions/2026-12-23-social-media-access.md)).

**Files:** `S/media-serve-store.ts` (`decideSocialMediaServeAccess`, `findNarrowestSocialMediaBind`, `resolveServeViewContext`); `S/posts.ts` (`mediaBindIsRestricted`, `canViewBoundMedia`, `canViewPost`); `src/app/api/media/social-serve-gate.ts` (`gateSocialMediaServe`); `src/app/api/media/[id]/route.ts`; `src/app/api/media/file/[...key]/route.ts`; `src/core/media/file-bytes.ts` (`Cache-Control` from `restricted`).

**Landed:** Bind lookup runs first. Social off loads unbound files and files whose only Social bind is a visible public post; private Social binds 404. A thrown gate 404s. A missing Social door 404s only files Media marks as Social uploads; CMS/library files still load. Held, staff-hidden, group-held, and page-only files that a viewer may read are `restricted: true` (no public cache). Attach `audience_too_wide` stays.

**Original gap:** Social off, a missing `decideSocialMediaServeAccess`, and a thrown gate all returned `{ allow: true, restricted: false }`. Guest pack-settings failure set `guestCanReadPublic` true. `mediaBindIsRestricted` ignored `pageId`, `pendingReview`, `staffHidden`, `groupHold`, and `groupModeratorHidden`.

**Dependencies:** none.

**Success test:** Social off + friends-only bind → deny for a stranger; Social off + unbound or public-post bind → allow; held or page bind that the viewer may read → `restricted: true`.

**Failure test:** missing door on a Social upload, thrown gate, or Social-off private bind does not return unrestricted allow.

---

### 2. A2 P0 link preview SSRF via redirects and DNS

**Status:** in tree.

**Files:** `S/share-links.ts` (`classifyLinkUrl`, `isPrivateOrInternalHostname`); `S/share-links-store.ts` (`fetchLinkPreview`, `createLinkPost`).

**Landed:** Preview fetch follows redirects manually, re-checks each hop, resolves DNS, refuses a private address, and connects to the checked IP. A refused fetch still saves the public URL with an empty snapshot.

**Original gap:** `classifyLinkUrl` refused a hostname that is already a private literal or a reserved local name. `fetchLinkPreview` used `redirect: 'follow'` and did not resolve DNS or re-check the final URL.

**Dependencies:** none.

**Success test:** a public URL whose preview host stays public returns title / description / image when the response is HTML.

**Failure test:** a URL that redirects to a private address, or a hostname that resolves to a private address, does not fetch that address.

---

### 3. D1 P1 group/page albums: swapped `(userId, ownerId)` arguments

**Status:** in tree.

**Files:** `S/actions.ts` (`createAlbumAction`, `addAlbumItemAction`); `S/groups-store.ts` (`isUserActiveGroupMember`); `S/pages-store.ts` (`isUserPageAdmin`); `S/albums-actions.test.ts`.

**Landed:** Create and add call `isUserActiveGroupMember({ userId, groupId })` and `isUserPageAdmin({ userId, pageId })`. Action-level tests cover both orders.

**Original gap:** Create and add called `isUserActiveGroupMember(ownerId, gate.userId)` and `isUserPageAdmin(ownerId, gate.userId)`.

**Dependencies:** none.

**Success test:** active group member creates a group album; page admin adds a file to a page album.

**Failure test:** swapped ids no longer treat the group or page id as the user id; a non-member or non-admin is refused.

---

### 4. A3 P1 private shares listed to everyone; A5 P1 blocked/hidden members visible in comments, reactions, and shares; A6 P1 rejected group post can go public

**Status:** in tree.

**Files:** `S/share-links-store.ts` (`listShareEngagementByTargetIds`); `S/public/FeedPostList.tsx`; `S/comments-store.ts` (`listCommentsForPosts`); `S/reactions-store.ts` (`listFeedReactions`); `S/posts.ts` (`decideSetPostAudience`); `S/posts-store.ts` (`setPostAudience`); `S/actions.ts` (`setPostAudienceAction`).

**Landed:** Share engagement, comments, and reactions keep a row only when `canViewPost` allows that share and the author or actor is neither blocked nor account-hidden. A `groupModeratorHidden` post cannot change audience, including to public.

**Original gap:** Share engagement listed every non-held share of a target, including a private share. Comment, reaction, and share lists did not omit a blocked or hidden member. A rejected group post (`groupModeratorHidden`) could change audience, including to public.

**Dependencies:** none.

**Success test:** a public share appears in the sharer list for a viewer who can see the original; a friends-only comment from a friend appears.

**Failure test:** a private share is absent for a stranger; a blocked or hidden member is absent from comments, reactions, and shares; `setPostAudience` on a rejected group post to `public` is refused.

---

### 5. A4 P1 blocked words, bans, comment length, and group cap bypassed on some writes

**Status:** in tree.

**Files:** `S/posts-store.ts` (`createPost`, `editPost`); `S/posts.ts` (`decideEditPost`); `S/comments-store.ts` (`createComment`, `editComment`); `S/groups-store.ts` (`createGroupWallPostInDb`, `acceptGroupInvite`); `S/pages-store.ts` (`createPageWallPostInDb`); `S/share-links.ts` (`decideCreateLinkPost` / `decideCreateSharePost`).

**Landed:** Create and edit refuse a blocked word, a banned actor, and a comment over `commentLengthLimit`. Group wall, page wall, link, and share create refuse a blocked word. Invite accept at `maxGroupMembers` returns `member_cap`.

**Original gap:** Create of a home text post checked blocked words and ban. Edit post, edit comment, group wall, page wall, link, and share skipped blocked words. Comment edit skipped length. `acceptGroupInvite` skipped `maxGroupMembers`.

**Dependencies:** none.

**Success test:** a clean edit, wall post, share note, and invite accept under the cap succeed.

**Failure test:** a blocked word on edit or wall create is refused; an over-length comment edit is refused; invite accept at the cap returns `member_cap`.

---

### 6. B1 P1 no post/comment report action or UI; D2 P1 Hide on story/member reports changes nothing, and post hide is not transactional

**Status:** in tree.

**Files:** `S/reports-store.ts` (`createReport`, `createStoryReport`, `createMemberReport`, `resolveReport`); `S/actions.ts` (`reportPostAction`, `reportCommentAction`, `reportStoryAction`, `reportMemberAction`, `resolveSocialReportAction`); `S/public/SocialOptionsMenu.tsx`; `src/modules/social/schema.ts` (`sf_social_reports.postId` nullable); `src/modules/social/admin/SocialReportsPage.tsx`.

**Landed:** A member can report a post or a comment they can see. Hide staff-hides a post or comment; Remove deletes a story; Ban sets `bannedAt`. Resolve + content change is one transaction. Story and member rows stay valid with null `postId`.

**Original gap:** Store `createReport` existed. No member action or post/comment Report control. Story and member reports stored `postId` null. `resolveReport` hid only when `next.postId` was set. Report status update and post hide were separate writes.

**Dependencies:** none.

**Success test:** report a visible post; resolve Hide staff-hides that post; story Hide changes the story.

**Failure test:** report of a post the viewer cannot see is refused; Hide on a story report with null `postId` does not no-op; a failed hide rolls back the resolve.

---

### 7. B2 P1 no unfriend, cancel request, or unblock; B3 P1 no leave group or decline invite

**Status:** in tree.

**Files:** `S/friends-store.ts` (`cancelFriendship`, `unfriend`, `unblockUser`); `S/groups-store.ts` (`leaveGroup`, `declineGroupInvite`); `S/actions.ts` (`cancelFriendAction`, `unfriendAction`, `unblockUserAction`, `leaveGroupAction`, `declineGroupInviteAction`); `S/public/PeopleActions.tsx`; `S/public/GroupActions.tsx`.

**Landed:** A member can cancel an outgoing request, unfriend, and clear their own block. A member can leave a group and decline an invite. Staff bypass stays additive.

**Original gap:** Friend cancel, unfriend, and unblock existed on the store and server door. Member actions and UI did not. Group leave and invite decline had neither store helpers under those names nor member actions.

**Dependencies:** none.

**Success test:** unfriend removes the accepted pair; leave removes active membership; decline invite clears the invite row.

**Failure test:** unfriend of a blocked pair is refused; leave by a non-member is refused; decline with no invite is refused.

---

### 8. D6 P1 photo reuse breaks public posts; D5 P2 album/story page and file audiences disagree

**Status:** in tree. D6, D5 albums, and D5 stories.

**Files:** `S/media-serve-store.ts` (`findNarrowestSocialMediaBind`, `narrowerBoundMediaOwner`, `pickSocialMediaServeOwner`); `S/posts.ts` (`albumOwnerMediaAccess`, `storyMediaAccess`, `canViewPost`); `S/albums.ts` (`canViewAlbum`); `S/stories.ts` (`canViewStory`); `S/public/SocialMemberAlbumsSection.tsx`.

**Landed:** A visible public post keeps its photo public even when the same file is in an album or story. After that post is deleted, hidden, or narrowed, the narrower audience applies. Member albums and their photos are friends-only. Story pages and story files are friends-only (`canViewStory` + `storyMediaAccess`).

**Original gap:** Serve kept the narrower bind, so a public-post photo also in an album or story was served as friends. Member album pages allowed any `canInteract` viewer; album files served as friends. Story pages used `canInteract`; story files served as friends.

**Dependencies:** step 1 (serve gate). Photo-reuse law is the 2026-12-23 media-access decision.

**Success test:** stranger loads a public-post photo that is also in the author’s album; a friend opens a member album and its photo.

**Failure test:** after the public post is deleted or narrowed, the stranger is denied; a non-friend is denied the member album and its photo.

---

### 9. D3 P1 no notifications for comments, reactions, or mentions

**Status:** in tree.

**Files:** `S/notify.ts` (`notifySocialMember`); `S/comments-store.ts`; `S/reactions-store.ts`; `S/mentions-tags-saves-store.ts`; `S/email.ts` (friend request already called `recordNotificationThroughDoor`); `packages/module-notifications/src/api.server.ts`; `src/modules/social/manifest.ts` (`optionalRequires` includes `product:notifications`).

**Landed:** A comment, a reaction, and a post mention record a Notifications row when that pack is on. Pack off or a thrown door leaves the Social write saved. Self and blocked members are skipped. Cross-pack call stays on the Notifications door.

**Original gap:** Comment and reaction writes did not record a notification. Mention notify listed ids and did not call the Notifications door. Friend-request mail already did.

**Dependencies:** Notifications pack in tree.

**Success test:** comment on another member’s post records one notification for the author when Notifications is on.

**Failure test:** Notifications off or thrown door leaves the comment saved and writes no Social notification table.

---

### 10. C1 P1 poll results and own vote not shown

**Status:** in tree.

**Files:** `S/public/FeedPostList.tsx`; `S/public/PollPostActions.tsx`; `S/polls-checkin-store.ts` (`listFeedPollResultsForViewer`, `findPollVote`, `votePoll`).

**Landed:** Poll cards show the viewer’s option and vote counts. A viewer who cannot see the post does not receive vote rows. A closed poll still refuses a new vote.

**Original gap:** Vote save worked. The card never received the viewer’s option, and it never showed counts.

**Dependencies:** none.

**Success test:** voter sees their option and the counts.

**Failure test:** a viewer who cannot see the post does not receive vote rows; a closed poll still refuses a new vote.

---

### 11. D4 P1 story replies and reactions save nothing

**Status:** in tree ([2026-12-23-social-chat-story-replies](./decisions/2026-12-23-social-chat-story-replies.md)).

**Files:** `S/public/StoryScreen.tsx`; `S/actions.ts` (`replyToStoryAction`, `setReactionAction`); `S/story-reply-store.ts`; `packages/module-chat/src/api.server.ts` (`openOrCreateDm`, `sendMessage`); `S/reactions-store.ts`.

**Landed:** A story reply goes through Chat. A story reaction writes `sf_social_reactions` with `targetType` `story`. Chat off hides the reply box and keeps reactions. A blocked member cannot react or reply.

**Original gap:** Reply and reaction chrome was on the story frame. Neither wrote.

**Dependencies:** Chat-call decision, now accepted.

**Success test:** reply creates or appends a Chat message; reaction writes `sf_social_reactions`.

**Failure test:** reply does not store a Social comment as a substitute for Chat; a blocked member cannot react.

---

### 12. C9 P1 Challenges have no member actions or UI

**Status:** in tree ([2026-12-23-social-1-0-scope](./decisions/2026-12-23-social-1-0-scope.md), [2026-12-23-social-challenge-1-0](./decisions/2026-12-23-social-challenge-1-0.md)).

**Files:** `S/api.server.ts` (`createChallenge`, `inviteToChallengeNotifying`); `S/challenge-store.ts`; `S/challenge.ts`; `S/actions.ts` (Challenge member actions); `S/public/FeedComposer.tsx`. Watch chip stays out.

**Landed:** A member can create a Challenge, invite (including more than one friend), accept, decline, submit an entry, like, and open the Challenge from Social UI. 1.0 leaves premium multi-invite open. Composer Challenge chip ships, gated by `allowChallenge`. Watch chip stays out.

**Original gap:** Backend and admin challenge settings existed. Members had no create / invite / accept / entry UI.

**Dependencies:** [2026-12-23-social-challenge-1-0](./decisions/2026-12-23-social-challenge-1-0.md).

**Success test:** member creates a Challenge post and the challenged friend can open it.

**Failure test:** Challenge off (`allowChallenge`) refuses create; Watch chip is still absent.

---

### 13. P2: A8 orphaned rows after deletes; E1 missing rate limits; E4 missing action/database tests; C8 staff access gaps

**Status:** in tree.

**Files:** `S/posts-store.ts` (`deletePost` keeps report rows); `S/stories-store.ts` (`deleteStory` closes open story reports); `S/actions.ts` (`requireSocialMemberWrite`); `S/rate-limit-actions.test.ts`; `S/delete-cascade.test.ts`; `S/posts.ts` (`canViewPost` page posts include `canManagePosts`); `S/staff-grant.ts`.

**Landed:** Post delete keeps report rows. Story delete closes open story reports. Named member writes call the Social write limiter. Action tests cover save under and past the cap, and post/story delete cascade. Staff page-post private-read is in `canViewPost`.

**Original gap:** Story delete could leave story reports. Several member writes skipped the Social write limiter. Action and database tests were thin next to memory tests. Staff private-read stopped at page posts.

**Dependencies:** steps 1–12 first (cutover blockers).

**Success test:** a limited write under the cap succeeds; staff who are page admin still read a page post.

**Failure test:** write past the cap is refused; story delete does not leave an open story report.

---

### 14. P2: C2 Save control and state; C3 group moderator Hide; C6 tags/mentions on other post kinds; C7 album thumbnails; B4 removal tools

**Status:** in tree.

**Files:** `S/public/FeedPostList.tsx`; `S/public/SocialHomeFeedPage.tsx` (`showSave`); `S/public/SocialOptionsMenu.tsx` (`hideGroupWallPostAction`); `S/groups-store.ts` / `S/pages-store.ts` (`syncPostMentionsAndTags` on wall create); `S/public/AlbumActions.tsx` (thumbnails, remove item, delete album); `S/actions.ts` (`removeAlbumItemAction`, `deleteAlbumAction`).

**Landed:** Home feed Save matches tag/saved. Group moderator Hide is on the wall. Wall posts sync mentions and tags. Album list shows thumbnails. Album item and album removal actions exist.

**Original gap:** Home feed had no Save control. Group moderator Hide action existed and had no UI. Group and page wall create skipped mention/tag sync. Album list had no thumbnails. Album item/album removal actions were missing.

**Dependencies:** step 13 optional; not a cutover blocker.

**Success test:** save from home feed; moderator hide removes the post from the wall for other members; album tile shows an image.

**Failure test:** save of a post the viewer cannot see is refused; a non-moderator cannot group-hide.

---

### 15. P2: C4 pagination; E2 repeated queries; C5 search coverage

**Status:** in tree. Search owner decided ([2026-12-23-social-search-owner](./decisions/2026-12-23-social-search-owner.md)).

**Files:** `S/public/SocialHomeFeedPage.tsx` (cursor + older link); `S/public/SocialPeoplePage.tsx`; group/page walls and directories; `S/public/FeedPostList.tsx` (batched comments, reactions, shares, personas); `S/feed-search.ts`; Search pack `src/modules/search/manifest.ts`.

**Landed:** Named Social lists page with `before` / `beforeId`. Feed cards batch comments, reactions, shares, and personas for the page. Social search covers people, groups, and post bodies on `/feed`. Social owns that member search. `product:search` stays `/search` over published pages.

**Original gap:** Some Social lists still loaded one window. Feed card load repeated queries. Social search covered people, groups, and post bodies on `/feed`; whether Social search or the Search pack owns member search stayed open.

**Dependencies:** Search owner is decided.

**Success test:** a second page of the named list returns the next visible rows.

**Failure test:** a viewer does not receive a row `canViewPost` denies on page two.

---

### 16. P2: D7 verify who receives group announcement mail

**Status:** in tree. Recipients verified against Email Manager + Social. The rule matched Email Manager audience resolution, so this slice documented it and left the emit unchanged.

**Files:** `S/groups-store.ts` (`announceGroupPostNotifying`); `S/email.ts` (`emitGroupAnnouncedEmail` payload `groupId`, `postId`, `actorUserId`); `src/modules/email-manager/triggers.ts` (`product:social/group.announced`); `src/modules/email-manager/engine.ts` (`resolveEmailAudience`); `src/modules/email-manager/audience.ts`.

**Landed recipient rule:** After the pin, Social emits `product:social/group.announced` with `groupId`, `postId`, and `actorUserId`. Email Manager sends to the matched enabled rule audience: literal `to` addresses plus email values at `toFromPayload` paths. Those three payload fields are ids, so a payload-path audience on them resolves to no addresses. Email Manager seeds no starter rule for this trigger. With no enabled matching rule, or with a rule whose audience resolves empty, the emit skips. Mail failure does not roll back the pin.

**Original gap:** Social emitted the trigger. Recipients were unverified.

**Dependencies:** none beyond reading the mail rule.

**Success test:** after verification, an announcement mails the accepted audience (the matched rule’s resolved addresses).

**Failure test:** mail failure does not roll back the pin (already the emit contract).

---

### 17. P3: D8 silent member-report errors; E3 raw HTML fallback on save; E5 unused actions and hardcoded English; F1 final docs check

**Status:** in tree.

**Files:** `S/public/MemberReportForm.tsx` (`useActionState(reportMemberAction)` surfaces `state.error`); `S/post-body.ts` (`sanitizedSocialPostBody`); `S/actions.ts` (unused `createGroupAction` / `createPageAction` / `editPollAction` removed); named member copy in `AlbumActions`, `PollPostActions`, `SocialOptionsMenu`; owner README, standing, live map, this plan, and [2026-12-23-social-media-access](./decisions/2026-12-23-social-media-access.md).

**Landed:** Member report errors show on the profile form. Save stores only sanitized HTML. Unused create actions are removed. Named member copy uses message packs. F1 checked those claims against code and marked landed steps in tree. D7 announcement recipients are in tree. Search owner is decided. Group and page Report is in tree ([2026-12-23-social-group-page-reports](./decisions/2026-12-23-social-group-page-reports.md)).

**Original gap:** Member report errors never reached the profile form. Empty sanitize fell back to raw HTML. Some actions and copy were unused or hardcoded English. Docs needed a last check against code.

**Dependencies:** earlier steps that change the same files.

**Success test:** a refused member report shows the error; sanitized body saves.

**Failure test:** raw HTML is not stored when sanitize returns empty; `npm run check:docs` passes.

---

### 18. Group and page Report

**Status:** in tree ([2026-12-23-social-group-page-reports](./decisions/2026-12-23-social-group-page-reports.md)).

**Files:** `src/modules/social/schema.ts` (`sf_social_reports.groupId`, `pageId`); `src/core/db/migrations/0133_social_group_page_reports.sql`; `S/reports-store.ts` (`createGroupReport`, `createPageReport`, `resolveReport`); `S/actions.ts` (`reportGroupAction`, `reportPageAction`); `S/public/EntityReportControl.tsx`; `S/public/SocialGroupPage.tsx`; `S/public/SocialPagePage.tsx`; `S/reports.test.ts`; `S/reports-store.test.ts`.

**Landed:** `sf_social_reports` names exactly one of a post, story, member, group, or page. A member can report a group or page they can open. The owner is `self`. A draft the viewer cannot open is `cannot_view`. Resolve Remove deletes that group or page and closes the report in one transaction.

**Original gap:** Groups and pages had no Report control. Resolve could not name those targets.

**Dependencies:** step 6 (post/comment/story/member reports).

**Success test:** report a group or page the viewer can open; resolve Remove deletes that group or page.

**Failure test:** the owner cannot report their own group or page; a draft the viewer cannot open is refused.

---

## Checks

Each slice: `npm run lint`, the named `test:unit` files, and `npm run check:atomic` when a manifest, schema, or public door changes. Close ran `npm run check:docs` and `npm run check:migrations`. Leftover open items stay on the live map.
