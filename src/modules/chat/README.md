# product:chat

Messenger-style member chat. ASN 1.0 is slices 1–8: direct messages, inbox, Seen, reports, who may start a chat, images, groups, and PDF or plain text. Reactions, reply, typing, search, and mute wait until those slices are in tree. Video files and calls stay out. Staff do not browse inboxes.

Plan: [chat-pack-plan](../../../docs/project-context/docs/chat-pack-plan.md). Coding order: [chat-build-spec](../../../docs/project-context/docs/chat-build-spec.md).

Decisions live in `@seraxes/module-chat` `rules.ts`. Tables are `sf_chat_*`. `defaultEnabled: false` until the ASN install turns the pack on.

The member route is `/messages`. The inbox store and thread composer are the next pass. The rules the spec names are tested.
