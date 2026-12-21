---
kind: reference
last_verified: 2026-12-20
---
# product:chat — pack plan

**Status:** The aim is a Messenger-style member chat. Chat is an advanced module (`product:chat`, `requires` Profiles). Slices 1–8 are in [chat-build-spec](./chat-build-spec.md). Scaffold is in tree: manifest, door, `sf_chat_*` in `0114_chat.sql`, pure rules in `@seraxes/module-chat`. Slice 2 send store (`openOrCreateDm`, `sendMessage`, `listMessages`), slice 3 inbox (`listInbox`, `markRead`, member `/messages` and `/messages/[conversationId]`), slice 4 reports (`reportMessage`, `tombstoneMessage`, `/admin/chat`, account doors), slice 5 who may message (`sf_chat_prefs`, Social `areBlocked` / `findFollow`), slice 6 images (`sf_chat_attachments`, member upload context `chat-draft`, `decideChatMediaServeAccess`), slice 7 groups (`createGroup`, `renameGroup`, `addGroupMember`, `removeGroupMember`, `leaveGroup`), slice 6b serve-gate fix, slice 8 documents (PDF and plain text), the 8b audit hardening (private chat objects, inbox preview inside the member window, own-draft picker, purge media and group admin, per-attempt send key, member `dmPolicy` and staff `chatDisabledAt` writes, report rate limit, dedupe, and canned reasons, message paging), and the 8c audit follow-up (privatize existing Chat files, staff Media actions refuse Chat files, `chat-bound` context, tombstone deletes files, report `sender_id`, missing-account refusal) are in tree. Slices 9–10 stay out. Later behaviors in this file wait until slices 1–8 are in tree. Live map: [architecture-current](./architecture-current.md).  
**Queue:** This file does not move the live map. Shop stays out of ASN 1.0 ([2026-11-26-chat-shop-stream](./decisions/2026-11-26-chat-shop-stream.md)).  
**Staff read:** [2026-11-29-chat-staff-read](./decisions/2026-11-29-chat-staff-read.md).

**Principle:** Never rebuild an existing module’s job ([sf-module-ownership](../../../.cursor/rules/sf-module-ownership.mdc), [sf-architecture](../../../.cursor/rules/sf-architecture.mdc)).

## Aim

A signed-in member opens **Messages**, sees their conversations, opens one, and sends. A direct message is two people. A group has a name and a member list. The thread updates after a send without a second database or a private socket server.

Chat owns the conversation. Profiles is the person. Media is the file. Social is the block and the follow, when that pack is on. RealtimePort delivers the ping. Postgres stores the row. Event and page comments stay on Social’s conversation engine. Marketplace still owns the offer.

## Member screen

`/messages` is the inbox. On a wide screen the open thread sits beside the list. On a narrow screen the list and `/messages/[conversationId]` are separate views. Color comes from the active skin tokens. There is no per-chat theme.

Each inbox row shows the Profiles avatar and name, `last_preview`, `last_message_at`, and the unread count. The list is ordered by `last_message_at`. A group row uses the group title.

The thread lists messages in `seq` order inside that member’s window. The member’s own messages sit on one side. A tombstone shows a removed line and keeps its place. The composer is a plain textarea: Enter sends, Shift+Enter inserts a newline. `EmojiInsertButton` appears when rich-editor is on. Image and document attach appear when media is on. A document in the thread is a download link with the stored name.

**New message** searches people through Profiles. Choosing a person runs `openOrCreateDm`. When Social is on, the member header may link to `/messages?with=<userId>`. That link calls the same door. Social does not store the thread. Chat off hides the link. The inbox search still works when Social is off.

In a direct message, the latest own message shows **Seen** when the other member’s `lastReadSeq` covers that seq. A group shows the unread count on the inbox row. Slices 1–8 have no separate delivered cursor.

A refused start or send shows one generic failure. Rate limit stays its own message. The client does not learn whether the cause was a block, a closed inbox, or a disabled chat.

Admin `/admin/chat` is the report queue. It has no control that opens a member inbox.

## What lands when

| When | Member can |
| --- | --- |
| **Slices 1–8** | Open an inbox, start a direct message, send text, see unread and Seen, tombstone their own message, report a message, set who may message them, send up to four images, create a group of at most 32, send a PDF or plain text |
| **After slices 1–8, still this pack** | React, reply, edit, forward, search inside a thread they belong to, mute, pin, archive, typing, active status, a requests folder for people they do not follow, voice notes, nicknames. One behavior per later slice. Do not start these until slices 1–8 are in tree |
| **Slices 9–10, later** | One video file per message (slice 9), after Media can upload and serve video. One-to-one audio calls on a later Core RTC port (slice 10). Chat decides membership only |
| **Other owners** | Live video stays in Social. Push and email of “you have a message” stay in Notifications, which calls this door and does not store the thread. Offers stay in Marketplace |

## Ownership

| Owns | Consumes |
| --- | --- |
| Conversations, members, messages, read cursors, attachment ids, chat reports, per-user message preference | **profiles** (name, avatar). Hard `requires` |
| Direct messages and group chats (one conversation table) | **media** (optional). `mediaId` only. Bytes stay on MediaStorage (local or S3) |
| Report snapshots and the report queue | **rich-editor** (optional). `EmojiInsertButton` when that pack is on. Plain text either way |
| Mute, pin, and archive, when those slices exist | **social** (optional). `areBlocked` and `findFollow` from `@/modules/social/api.server` when Social is on |
| | **Core RealtimePort**. Server `publish` only. Browser keeps `/api/realtime` |
| | **Core RateLimiter**. **Core JobRunner** for unbound drafts |
| | **Core account retention**. export / hide / purge doors, same lists as Social |

**Rule of thumb:** Chat owns the conversation. Profiles is the person. Media is the file. Social is the block and the follow, when that pack is on. RealtimePort delivers the ping. Postgres stores the row. There is no second database and no MongoDB.

Marketplace inquiries stay Marketplace. When Chat exists it may carry that thread later. Marketplace still owns the offer and the sold-to link.

## Delivery

Postgres is the record. A per-conversation `seq` is the cursor. The bump is `UPDATE … RETURNING` on the conversation row inside the send transaction, not a Postgres sequence.

The unique send key is `(conversation_id, sender_id, client_key)`. A conflict returns the existing row.

After commit, publish to each current member’s `user:{userId}` channel: conversation id, message id, seq, sender id, kind. No body, no preview, no file URL. Do not log that payload. A failed publish does not roll the row back. The client fetches the message. That fetch checks membership and `firstVisibleSeq` again.

If an event seq is greater than the last seq the client has for that conversation plus one, the client fetches history. On SSE reconnect and on tab focus, the client refetches the inbox. The user channel does not replay.

Inbox preview is a column on the conversation, read by the list query. It is not taken from the bus. Message JSON is `Cache-Control: private, no-store`.

Typing, presence, and a `chat:{conversationId}` channel wait until after slices 1–8. That channel, when it exists, follows the Maps `realtimeChannelAcl` pattern and is subscribed only while the thread is open.

A second app process still needs `STARFORGE_REALTIME_FANOUT=redis` ([scale](../../ops/scale.md)).

## Product rules

1. **One conversation.** A direct message is two members and no title. `user_low` and `user_high` are the two user ids sorted, unique where `kind = dm`. A concurrent create returns that row. A member cannot direct-message themselves. A group has a name, one admin, and a cap of 32. Group rows leave the pair columns empty.
2. **Window.** Each member has `firstVisibleSeq`. Founding members start at 1. A later join sets it to `last_seq + 1`. Leave or removal drops access, including older messages. A re-add sets `firstVisibleSeq` to the then-current tip. History and the media gate both enforce the window.
3. **Admin.** The creator is the only admin. If the admin leaves and other members remain, the earliest remaining `joinedAt` becomes admin. If the admin is the last member, the conversation closes and sends are refused.
4. **Body.** Plain text, 4,000 characters, escaped on render. No edit in slices 1–8. Slice 2 requires a non-empty body. From slice 6, a message may be attachments only, up to 4 per message.
5. **Delete.** The sender may tombstone their own message: body cleared, attachments no longer served, seq kept. Report-queue staff may tombstone a reported message.
6. **Unread and seen.** `lastReadSeq` against the conversation, written when the thread is open. Unread counts non-tombstone messages inside the member’s window with seq greater than `lastReadSeq`. In a direct message, Seen uses the other member’s `lastReadSeq`. It does not add a column.
7. **Who may start.** A chat preference, not a Profiles column: `everyone` (default), `followers`, or `nobody`. `followers` means people the recipient follows. That choice is enforceable only while Social is on. If Social is off and the stored value is `followers`, new starts fail closed. The preference gates new direct messages and group adds. Existing conversations stay. New conversations are capped per day (pack setting, default 20) via RateLimiter.
8. **Blocks.** When Social is on, a block stops a new direct message and stops a group add. It does not remove someone from a group they already share. Existing direct-message history stays readable. Block, closed inbox, refused add, and disabled chat all return one generic `refused`. The client does not learn which rule fired. Rate limit stays its own reason.
9. **Files.** Images: PNG, JPEG, GIF, WebP, member upload path, 5 MB. Documents, in their own slice: PDF and plain text only. No DOC or DOCX until a scanner exists. Media ingest sniffs magic bytes. Chat does not ship a sniffer. Uploads before a conversation exists use ledger context `chat-draft`. A job deletes unbound drafts older than 24 hours. Private objects, site-relative `/api/media`, 404 outside the window, `Cache-Control: private`. No public bucket redirect. Chat files stay out of the admin, organizer, and avatar libraries. Send and the draft sweep share a per-media lock. Video files wait on Media video upload and playback. Chat binds a `mediaId` and does not own a second video pipeline.
10. **Reports.** Chat table, not Social post reports. The row copies the reported message and the five preceding messages. Staff read that snapshot only. A later delete does not change it. The snapshot is deleted when the report is resolved. A person confirms that retention sentence before it is shown to users.
11. **Account.** export / hide / purge on the chat door, registered beside the other packs in `src/core/auth/account-retention-store.ts`. Purge removes memberships, deletes files that member uploaded, and clears the sender id on messages other people still hold. Report snapshots of that person go with the purge. This is product behavior, not a legal notice.
12. **Staff.** App admins do not browse inboxes ([2026-11-29-chat-staff-read](./decisions/2026-11-29-chat-staff-read.md)). They act on the report queue and may disable a member’s chat.
13. **Calls.** Out of slices 1–8. A later Core RTC port. One-to-one audio first, SFU, TURN. Not Social live video. Not RealtimePort media.

## Public door

`@/modules/chat/api` and `api.server`. Door id: `chat-api-server` for the server barrel. `runChatDoor(isEnabled, work)` matches Marketplace: off returns `{ ok: false, reason: 'disabled' }` and does not run `work`.

## Explicit non-goals

- A second database, a chat service, or a Socket.IO server.
- End-to-end encryption. The server can read stored messages so the report snapshot can be copied.
- Email of message bodies. Notifications calls this door later. Chat does not import it.
- Disappearing messages, secret chats, and a per-chat color theme.
- Rebuilding emoji, media, profiles, or live video inside this pack.
- Staff browsing or searching a member inbox.
