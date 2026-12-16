---
kind: reference
last_verified: 2026-11-29
---
# product:chat — pack plan

**Status:** In the ASN 1.0 queue after Ads slice 7 ([2026-12-16-asn-1-0-release](./decisions/2026-12-16-asn-1-0-release.md)). Do not scaffold `src/modules/chat` before Ads slice 7 is in tree. Slices 9–10 stay out. Live map: [architecture-current](./architecture-current.md). Coding order: [chat-build-spec](./chat-build-spec.md).  
**Queue:** After Ads slice 7. Shop stays out of ASN 1.0 ([2026-11-26-chat-shop-stream](./decisions/2026-11-26-chat-shop-stream.md)). This file does not move that queue.  
**Staff read:** [2026-11-29-chat-staff-read](./decisions/2026-11-29-chat-staff-read.md).

**Principle:** Never rebuild an existing module’s job ([sf-module-ownership](../../../.cursor/rules/sf-module-ownership.mdc), [sf-architecture](../../../.cursor/rules/sf-architecture.mdc)).

## Ownership

| Owns | Consumes |
| --- | --- |
| Conversations, members, messages, read cursors, attachment ids, chat reports, per-user message preference | **profiles** (name, avatar). Hard `requires` |
| Direct messages and group chats (one conversation table) | **media** (optional). `mediaId` only. Bytes stay on MediaStorage (local or S3) |
| Report snapshots and the report queue | **rich-editor** (optional). `EmojiInsertButton` when that pack is on. Plain text either way |
| | **social** (optional). `areBlocked` and `findFollow` from `@/modules/social/api.server` when Social is on |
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

Typing, presence, and a `chat:{conversationId}` channel wait. That channel, when it exists, follows the Maps `realtimeChannelAcl` pattern and is subscribed only while the thread is open.

A second app process still needs `STARFORGE_REALTIME_FANOUT=redis` ([scale](../../ops/scale.md)).

## Product rules

1. **One conversation.** A direct message is two members and no title. `user_low` and `user_high` are the two user ids sorted, unique where `kind = dm`. A concurrent create returns that row. A member cannot direct-message themselves. A group has a name, one admin, and a cap of 32. Group rows leave the pair columns empty.
2. **Window.** Each member has `firstVisibleSeq`. Founding members start at 1. A later join sets it to `last_seq + 1`. Leave or removal drops access, including older messages. A re-add sets `firstVisibleSeq` to the then-current tip. History and the media gate both enforce the window.
3. **Admin.** The creator is the only admin. If the admin leaves and other members remain, the earliest remaining `joinedAt` becomes admin. If the admin is the last member, the conversation closes and sends are refused.
4. **Body.** Plain text, 4,000 characters, escaped on render. No edit in v1. Slice 1 of messaging requires a non-empty body. Later, a message may be attachments only, up to 4 per message.
5. **Delete.** The sender may tombstone their own message: body cleared, attachments no longer served, seq kept. Report-queue staff may tombstone a reported message.
6. **Unread.** `lastReadSeq` against the conversation, written when the thread is open. Unread counts non-tombstone messages inside the member’s window with seq greater than `lastReadSeq`.
7. **Who may start.** A chat preference, not a Profiles column: `everyone` (default), `followers`, or `nobody`. `followers` means people the recipient follows. That choice is enforceable only while Social is on. If Social is off and the stored value is `followers`, new starts fail closed. The preference gates new direct messages and group adds. Existing conversations stay. New conversations are capped per day (pack setting, default 20) via RateLimiter.
8. **Blocks.** When Social is on, a block stops a new direct message and stops a group add. It does not remove someone from a group they already share. Existing direct-message history stays readable. Block, closed inbox, refused add, and disabled chat all return one generic `refused`. The client does not learn which rule fired. Rate limit stays its own reason.
9. **Files.** Images: PNG, JPEG, GIF, WebP, member upload path, 5 MB. Documents, in their own slice: PDF and plain text only. No DOC or DOCX until a scanner exists. Media ingest sniffs magic bytes. Chat does not ship a sniffer. Uploads before a conversation exists use ledger context `chat-draft`. A job deletes unbound drafts older than 24 hours. Private objects, site-relative `/api/media`, 404 outside the window, `Cache-Control: private`. No public bucket redirect.
10. **Reports.** Chat table, not Social post reports. The row copies the reported message and the five preceding messages. Staff read that snapshot only. A later delete does not change it. The snapshot is deleted when the report is resolved. A person confirms that retention sentence before it is shown to users.
11. **Account.** export / hide / purge on the chat door, registered beside the other packs in `src/core/auth/account-retention-store.ts`. Purge removes memberships, deletes files that member uploaded, and clears the sender id on messages other people still hold. Report snapshots of that person go with the purge. This is product behavior, not a legal notice.
12. **Staff.** App admins do not browse inboxes ([2026-11-29-chat-staff-read](./decisions/2026-11-29-chat-staff-read.md)). They act on the report queue and may disable a member’s chat.
13. **Calls.** Out of these slices. A later Core RTC port. One-to-one audio first, SFU, TURN. Not Social live video. Not RealtimePort media.

## Public door (planned)

`@/modules/chat/api` and `api.server`. Door id: `chat-api-server` for the server barrel. `runChatDoor(isEnabled, work)` matches Marketplace: off returns `{ ok: false, reason: 'disabled' }` and does not run `work`.

## Explicit non-goals

- A second database, a chat service, or a Socket.IO server.
- End-to-end encryption. The server can read stored messages.
- Email of message bodies. A future notifications pack calls this door. Chat does not import it. There is no Core domain-event bus to emit on.
- Typing, presence, edit, video, and voice in the messenger slices.
- Rebuilding emoji, media, or profiles inside this pack.
