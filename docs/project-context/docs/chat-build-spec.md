---
kind: reference
last_verified: 2026-12-20
---
# product:chat — build spec

**Status:** Coding order for the Messenger-style member chat. Scaffold, `sf_chat_*` (`0114_chat.sql`), pure rules, the slice 2 send store (`openOrCreateDm`, `sendMessage`, `listMessages`), the slice 3 inbox (`listInbox`, `markRead`, `/messages`, `/messages/[conversationId]`), the slice 4 reports (`reportMessage`, `tombstoneMessage`, `/admin/chat`, account doors), the slice 5 who-may-message gates (`sf_chat_prefs`, `decideDmStart`, `decideGroupAdd`), the slice 6 images (`sf_chat_attachments`, `decideChatMediaServeAccess`, `chat.draftSweep`), the slice 7 groups (`createGroup`, `renameGroup`, `addGroupMember`, `removeGroupMember`, `leaveGroup`), the slice 6b serve-gate fix, the slice 8 documents (PDF and plain text on the Media ingest door), the 8b audit hardening, and the 8c audit follow-up are in tree. Stay on the live map’s queue. Do not start slices 9–10. Live map: [architecture-current](./architecture-current.md).  
**Product rules:** [chat-pack-plan](./chat-pack-plan.md). If the two disagree, the pack plan wins on behavior and this file wins on which chat does the work.  
**Staff read:** [2026-11-29-chat-staff-read](./decisions/2026-11-29-chat-staff-read.md).

## How to run a slice

One slice per chat. Stop when its checks pass. Do not start the next slice in the same chat. The next store slice waits until the live map’s Active lane is Chat ([2026-12-16-asn-1-0-release](./decisions/2026-12-16-asn-1-0-release.md)). Slice 1’s door and manifest are already in tree; do not scaffold a second pack.

Every slice, once a build is allowed:

1. Copy Marketplace’s door (`runMarketplaceDoor` in `src/modules/marketplace/door.ts`). Public routes and admin routes come from the manifest, then `npm run modules:generate`. Do not add a hand-written page under `src/app` that bypasses the manifest. Admin chrome is Events / Page Settings. Selects on a `useActionState` form are controlled or remounted.
2. Cross-pack calls go through `@/modules/<id>/api` or `api.server`. Social facts used here are `areBlocked` and `findFollow` on `@/modules/social/api.server`. Do not import another pack’s `schema`, `store`, or `actions`. Do not add a row to `scripts/module-boundary-allowlist.json`.
3. Put decisions in a pure file that does not import `db`. Stores call those functions. Register each new test file on `test:unit` in `package.json`.
4. Manifest, schema, or public-door edits: generate if the manifest changed, then `npm run check:atomic`. Do not hand-edit `src/generated`.
5. Schema edits: `npm run db:migrate`. Tables are `sf_chat_*` in this pack’s `schema.ts` only. User ids and `mediaId` are plain text. No foreign keys to other packs. Owner-module `ADD COLUMN` only.
6. `npm run lint` must pass. A UI slice is not done until the changed public or admin flow has been used in the browser.

**Done when:** the slice’s success test and failure test are registered in `test:unit`, `npm run lint` passes, `npm run check:atomic` passes when the manifest, schema, or door changed, and `npm run db:migrate` has been run on a schema slice.

From slice 2 on, every slice also keeps these checks green:

- A non-member is refused on read, send, and bind.
- A removed member loses access on the next read.
- A retried send with the same client key is one row and does not bump `seq`.
- Two sends from the same `last_seq` produce the next two integers with no gap. The pure function takes the locked `last_seq` and returns `last_seq + 1` only for a new key.
- Publish targets are member user ids only. `canSubscribe` still allows `user:{id}` only for that user (Core, already shipped).

Media fetch joins those checks in slice 6. Room subscribe is not in these slices.

## Shared contracts

| Concern | Use |
| --- | --- |
| Pack off | `runChatDoor(isEnabled, work)` → `{ ok: false, reason: 'disabled' }`. `work` is not called |
| Person | `getPersonas` from `@/modules/profiles/api` |
| Live ping | `getRealtimePort().publish` after commit. Ids and seq only. Never the body |
| Rate limit | `getRateLimiter().consume` from `@/core/security/rate-limit`. Keys `chat-send:{userId}` and `chat-create:{userId}`. Staff are not exempt |
| Refusal | `refused` for block, dm policy, self-dm, disabled chat, and a refused add. `rate_limited` stays separate |
| Settings | `sf_module_settings` id `product:chat`. `newConversationDailyCap` default 20. `groupCap` default 32 |
| Preference | `sf_chat_prefs`. `dmPolicy`: `everyone` (default when no row), `followers`, `nobody`. Not a Profiles column |
| Chrome | `messages/en.json` and `messages/hu.json` on the first UI slice. Keys match |
| Account | Add `chat-api-server` methods to `ACCOUNT_HIDE_DOORS` and `ACCOUNT_PURGE_DOORS` in `src/core/auth/account-retention-store.ts` in the slice that adds those methods |

## Tables

Declared in this pack’s `schema.ts` and created by `0114_chat.sql`. A later slice adds a column on these tables. It does not add a second conversation, message, or attachment table.

| Table | Slice | Role |
| --- | --- | --- |
| `sf_chat_conversations` | 2 | `kind` (`dm` \| `group`), `user_low`, `user_high` (dm only, unique), `title`, `admin_user_id`, `last_seq`, `last_preview`, `last_message_at`, `closed_at` |
| `sf_chat_members` | 2 | Conversation, user, `joined_at`, `left_at`, `first_visible_seq`, `last_read_seq` |
| `sf_chat_messages` | 2 | Conversation, `seq`, sender, body, `client_key`, `deleted_at`. Unique `(conversation_id, sender_id, client_key)`. Unique `(conversation_id, seq)` |
| `sf_chat_prefs` | 5 | User, `dm_policy`, `chat_disabled_at` |
| `sf_chat_reports` | 4 | Reporter, message id, reason, status, snapshot JSON, resolved at |
| `sf_chat_attachments` | 6 | Message, `mediaId`, mime, byte size, name. Plain text `mediaId` |

## Slices (one chat each, when unparked)

### 1. Scaffold — in tree

Manifest `product:chat`, `layer: advanced`, `defaultEnabled: false`. Hard `requires`: `product:profiles`. `optionalRequires`: `product:media`, `product:rich-editor`, `product:social`. `runChatDoor`, `api.ts`, `api.server.ts`, README, `sf_chat_*` in `schema.ts` and `0114_chat.sql`, and a stub `/messages` are in tree. Pure rules live in `@seraxes/module-chat`. Do not scaffold a second pack.

**Success test:** the door is enabled, `work` runs, and the result comes back.  
**Failure test:** the pack is off, the result is `{ ok: false, reason: 'disabled' }`, and `work` is not called.

**Done when:** that file is on `test:unit`, lint, `check:atomic`.

### 2. Direct messages — in tree

Use the existing conversation, member, and message tables. Exports: `openOrCreateDm`, `sendMessage`, `listMessages`.

Pure rules: sort the pair, refuse a self pair, require a trimmed body of at most 4,000 characters, return the existing message on a repeated client key, allocate `last_seq + 1` only for a new key, hide seqs below `firstVisibleSeq`, and `needsHistoryFetch(lastSeen, eventSeq)` when `eventSeq > lastSeen + 1`.

Store: unique pair, `UPDATE … RETURNING` for `last_seq`, insert in that same transaction. Publish after commit to member `user:{id}` channels with ids and seq only. Publish failure leaves the row.

**Success test:** users `b` and `a` produce one pair `(a, b)`. A new client key on `last_seq` 3 yields seq 4. The same key returns that message and leaves `last_seq` at 4.  
**Failure test:** a non-member list or send is refused and does not write. An empty body is refused. A user id equal to itself is refused. `needsHistoryFetch(4, 6)` is true and `needsHistoryFetch(4, 5)` is false.

**Done when:** those tests are on `test:unit`, lint, `check:atomic`, `db:migrate`.

### 3. Inbox, unread, and the member UI

`listInbox` ordered by `last_message_at`. `markRead` sets `last_read_seq` and never moves it backwards or past `last_seq`. Unread ignores tombstones and seqs outside the window.

Public routes from the manifest: `/messages` and `/messages/[conversationId]`. Follow the member screen in [chat-pack-plan](./chat-pack-plan.md): inbox list, thread beside it on a wide screen, separate views on a narrow screen, skin tokens, plain textarea, Enter to send. Emoji control only when rich-editor is enabled (`EmojiInsertButton`). New message searches Profiles. When Social is on, a member-header link to `/messages?with=<userId>` uses the same create. Both message files (`en`, `hu`). On SSE reconnect and on tab focus the client refetches the inbox. It does not paint preview text from the event. In a direct message, the latest own message shows Seen when the other member’s `lastReadSeq` covers that seq.

**Success test:** `last_seq` 5, `last_read_seq` 2, one tombstone at seq 3, unread is 2. `markRead` to 5 yields unread 0. Seen is true when the other member’s `lastReadSeq` is at least the latest own seq, and false when it is behind.

**Failure test:** `markRead` to 9 when `last_seq` is 5 stores 5. A non-member cannot mark read and cannot load the thread. A group thread does not show a per-message Seen line.

**Done when:** those tests are on `test:unit`, lint, `check:atomic`. In the browser, send a message, see it after refresh, leave and come back, and confirm the inbox refetch does not require the event to carry the body.

### 4. Reports, tombstone, account doors

`sf_chat_reports`. `reportMessage` copies the target and the five preceding visible messages. `tombstoneMessage` clears the body and sets `deleted_at`. The sender may tombstone their own message. Staff may tombstone only a message that has an open report. Seq stays.

Admin route `/admin/chat` lists reports only. ACL area `chat` → `admin.chat`. Staff check: `viewer.isAppAdmin` or `viewerMayAccessAdminResource(viewer, 'admin.chat', 'edit')`. Neither check grants `listInbox` for a user who is not a member.

Account doors on `api.server`: `exportOwnChatRecord`, `hideOwnedChatContent`, `purgeOwnChatRecord`. Register hide and purge on the Core lists in `account-retention-store.ts`. Purge removes memberships, drops that user’s attachment ids, clears sender id on messages that remain, and deletes report snapshots that include that user.

**Success test:** a report stores the target body and five preceding bodies. The sender’s tombstone clears the live body and leaves the snapshot. An app admin pass is the queue check only.  
**Failure test:** an app admin who is not a member is refused `listInbox` and `listMessages`. A staff tombstone of a message with no open report is refused and does not write.

**Done when:** those tests are on `test:unit`, lint, `check:atomic`, `db:migrate`. In the browser, open the report queue, resolve one report, and confirm the control still shows the saved state. Confirm the queue has no control that opens a member inbox.

### 5. Blocks and who may message

`sf_chat_prefs`. `decideDmStart` and `decideGroupAdd` take injected facts (`blocked`, `dmPolicy`, `senderIsFollowed`, `socialEnabled`, `chatDisabled`). The store loads block and follow through the Social server door when that module is enabled. It does not read Social tables.

New direct messages and group adds use those decisions. Existing threads stay readable, and a send in an existing direct message still fails with `refused` when a block or `nobody` applies. Daily create cap uses `chat-create:{userId}`.

**Success test:** `everyone` allows a start. `followers` allows it when `senderIsFollowed` is true.  
**Failure test:** `blocked`, `nobody`, `followers` with Social off, and `chatDisabled` each return `refused` and no other reason. A second create past the daily cap returns `rate_limited`.

**Done when:** those tests are on `test:unit`, lint, `check:atomic`, `db:migrate`.

### 6. Images and the serve gate — in tree

`sf_chat_attachments`. Up to 4 images. PNG, JPEG, GIF, WebP, through the member upload path, context `chat-draft` until send binds them in the same transaction. Empty body is allowed when at least one attachment binds. A JobRunner job `chat.draftSweep` deletes unbound `chat-draft` rows older than 24 hours.

`decideChatMediaServeAccess` on `api.server`. The host routes `src/app/api/media/[id]/route.ts` and `src/app/api/media/file/[...key]/route.ts` call it through `loadModuleDoor('chat-api-server')`. Media does not import Chat. Slice 6b identifies a chat file by `sf_chat_attachments` or Media owner context `chat-draft`. Unbound and not a chat draft: the route continues to the Social gate. Bound or draft and refused, a missing door, Chat off, or a thrown checker: 404. Allowed chat files stay site-relative, `Cache-Control: private`, and do not redirect to a public bucket URL. Tombstoned messages are refused.

**Success test:** a member whose window includes the message seq may be served that `mediaId`. A bound image send with an empty body stores one attachment and one message.  
**Failure test:** a non-member, a seq below `firstVisibleSeq`, and a tombstoned message are each denied. A fifth image is refused and does not write.

**Done when:** those tests are on `test:unit`, lint, `check:atomic`, `db:migrate`. In the browser, send an image, reload, and confirm the image request is same-origin and not a public storage URL.

### 7. Groups — in tree

Group create, rename, add, remove, leave. Cap from settings, default 32. `firstVisibleSeq` on add and on re-add is `last_seq + 1`. Leave sets `left_at`. Admin leave promotes the earliest remaining member. Last member leave sets `closed_at`.

**Success test:** a member added at `last_seq` 10 has `firstVisibleSeq` 11. After the admin leaves, the earliest remaining member is admin.  
**Failure test:** member 33 is refused and does not write. A removed member’s next `listMessages` is refused. A closed conversation refuses send.

**Done when:** those tests are on `test:unit`, lint, `check:atomic`, `db:migrate`. In the browser, create a group, add a member, leave as admin, and confirm the other member sees only messages from after they were added.

### 6b. Serve-gate fix — in tree

An unbound `chat-draft` file is served only to the member who uploaded it. A missing Chat door, a thrown checker, or Chat off 404s a bound or draft chat file and does not fall through to the Social unbound allow. `sf_chat_attachments.media_id` is unique (`0125_chat_attachments_media_uidx`). `chat.draftSweep` re-checks the bind immediately before delete and leaves a file that was bound in the meantime. Chat looks up `sf_media_owners` by `mediaId` on `@/modules/media/api.server`. The host gate loads that lookup through `loadModuleDoor('media-api-server')`.

**Success test:** the uploader may fetch their unbound `chat-draft` file. A bound image stays member-window only.  
**Failure test:** another member and a guest are denied that draft. A missing door 404s. A second bind of the same `mediaId` is refused and does not write. Sweep leaves a draft that became bound after the first check.

**Done when:** those tests are on `test:unit`, lint, `check:atomic`, `db:migrate`.

### 8. Documents — in tree

PDF and plain text only, still inside the 4-attachment cap and the 10 MB action limit. Media ingest has a server door Chat calls. That door sniffs magic bytes and refuses a client MIME that does not match. DOC, DOCX, and SVG are refused. A file named `.pdf` whose bytes are not a PDF is refused and does not write. Uploads record `chat-draft`. Bind uses `decideAttachment` for images plus those two document types. Download is `Content-Disposition: attachment` and `nosniff`. The slice 6 serve gate is reused. Images stay on the member upload path.

**Success test:** a PDF whose bytes match `%PDF` binds and a member in the window can be served it.  
**Failure test:** a DOCX, an SVG, and a file named `.pdf` whose bytes are not a PDF are refused and do not write.

**Done when:** those tests are on `test:unit`, lint, `check:atomic`.

### 8b. Audit hardening — in tree

Fixes the Chat audit findings on slices 1–8. It adds no Messenger behavior.

1. **Private files.** Chat images (`chat-draft` member uploads) and `ingestChatDraftDocument` files are stored with `privateObject` (MediaStorage `visibility: 'private'`, `private` row). They are served only through `/api/media` behind the Chat gate, which runs before the private-row 404, with `Cache-Control: private`. Documents get attachment plus `nosniff`. No public bucket redirect. The admin library, the member library without a context, the organizer library, and the form-attachments route leave `chat-draft` files out. `MEMBER_UPLOAD_MIME` is unchanged.
2. **Inbox window.** Preview and time come from `inboxPreview`. A last seq below `firstVisibleSeq` shows no preview and no time. A tombstoned last message shows no text.
3. **Picker.** The image library is `listChatDraftLibrary`: the member’s own `chat-draft` uploads that are not bound.
4. **Purge media.** After the purge commits, sent attachments and `chat-draft` uploads are deleted through `removeMediaAsset` on the Media door.
5. **Purge groups.** `purgeGroupOutcome` promotes the remaining member with the earliest `joinedAt`, or closes the group when nobody remains.
6. **Send idempotency.** One client key per attempt (`sendAttemptKey`), reused on retry of the same body and attachments.
7. **Prefs.** `setDmPolicy` is the member write (controlled select, RateLimiter `chat-prefs:{userId}`). `setChatDisabled` is the staff write for `chatDisabledAt` (`viewer.isAppAdmin` or `admin.chat` edit). Each write keeps the other field. Labels live in the message packs.
8. **Reports.** RateLimiter `chat-report:{userId}` (10 an hour). One open report per reporter and message (`sf_chat_reports_open_uidx`, `0126_chat_reports_open_uidx`). The reason must be a canned `CHAT_REPORT_REASONS` value (32 characters max), and it is stored.

Lower findings: `listMessages` pages with `beforeSeq` and `limit` (default 50, max 100) and returns `hasMore`. A sender who left or cannot see the message cannot tombstone it. `isMissingChatTableError` matches only a missing `sf_chat_*` table. Send and `chat.draftSweep` share a per-media advisory lock, so the sweep cannot delete a file that becomes bound before delete.

**Success test:** each finding has one in `packages/module-chat/src/hardening.test.ts` and `src/modules/chat/media-serve.test.ts`.  
**Failure test:** a pre-join preview, a tombstoned preview, another member’s draft in the picker, free-text and duplicate reports, a rate-limited report, a policy outside the set, a member calling the staff write, a left sender’s tombstone, a non-table error read as missing, and a sweep that races a bind are refused.

**Done when:** those tests are on `test:unit`, lint, `check:atomic`, `db:migrate`. In the browser: a new group member’s inbox hides the pre-join preview, a chat image URL stays same-origin `/api/media`, and a retried send does not duplicate.

### 8c. Audit follow-up — in tree

Existing Chat files are marked private and their objects are rewritten to a private ACL with a site-relative URL (`0127_chat_audit_followup`, `privatizePrivateMemberMedia`). Media staff delete, edit, and replace refuse a private Chat file by id. Bind rewrites the owner context to `chat-bound`, and `memberOwnsMedia` refuses both Chat contexts. Tombstone deletes the attachment files. Staff disable and re-enable use the stored report `sender_id`, including after resolve. A DM or group add refuses a missing account. Chat actions refuse a banned session. A `chat-draft` upload is refused while Chat is off. Send locks attachment ids in sorted order. The picker resolves unbound draft ids directly. The inbox door omits `lastSeq`. The report queue pages at 100.

**Success test:** the follow-up cases in `packages/module-chat/src/hardening.test.ts` and the Media source checks in `src/modules/chat/media-serve.test.ts`.  
**Failure test:** a missing account, a staff disable with no report, and a Chat file offered to `memberOwnsMedia` are refused.

**Done when:** those tests are on `test:unit`, lint, `check:atomic`, `db:migrate`.

### 9. Video files

Not until slices 1–8 are in tree, and not until Media can upload and serve video. Media owns the file: library upload, sniff, size cap, private store, and `/api/media` playback. Chat binds one `mediaId` per message and reuses the slice 6 gate. Chat does not ship a second video path. No transcode in Chat.

**Success test:** a bound video `mediaId` is served to a member in the window and is not published on the bus.  
**Failure test:** a non-member is 404, and a second video on the same message is refused.

**Done when:** those tests are on `test:unit`, lint, `check:atomic`.

### 10. Calls

Do not schedule this slice with the messenger. It waits on its own live-map line. One-to-one audio, a Core RTC port, an SFU adapter, and TURN. Chat decides membership only. Media bytes do not enter RealtimePort. Social live video is not this feature.

## What this spec does not start

The next store slice waits until the live map’s Active lane is Chat. Shop, calls, and the later Messenger behaviors (react, reply, typing, search, mute) are not part of slices 1–8. Notifications is its own pack after Chat slices 1–8.
