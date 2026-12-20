# product:chat

Messenger-style member chat. ASN 1.0 is slices 1–8: direct messages, inbox, Seen, reports, who may start a chat, images, groups, and PDF or plain text. Reactions, reply, typing, search, and mute wait until those slices are in tree. Video files and calls stay out. Staff do not browse inboxes.

Plan: [chat-pack-plan](../../../docs/project-context/docs/chat-pack-plan.md). Coding order: [chat-build-spec](../../../docs/project-context/docs/chat-build-spec.md).

Decisions live in `@seraxes/module-chat` `rules.ts`. Tables are `sf_chat_*`. `defaultEnabled: false` until the ASN install turns the pack on.

The public door exports `openOrCreateDm`, `sendMessage`, `listMessages`, `listInbox`, and `markRead`. A direct message is the sorted pair of two user ids. Send allocates `last_seq + 1` in the same transaction as the insert, and a repeated client key returns the existing row. `listInbox` is ordered by `last_message_at`. `markRead` sets `last_read_seq` and never moves it backwards or past `last_seq`. Unread ignores tombstones and seqs outside the member window. A non-member is refused. Staff do not browse inboxes.

Member routes are `/messages` and `/messages/[conversationId]`. The inbox lists Profiles avatar and name, preview, time, and unread count. A wide screen keeps the thread beside the list. A refused start or send shows one generic failure. Rate limit stays its own message.
