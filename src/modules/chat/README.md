# product:chat

ASN 1.0 slices 1–8. Direct messages, inbox rules, reports, who may start a chat, images, groups, and PDF or plain text. Video files and calls stay out. Staff do not browse inboxes.

Decisions live in `@seraxes/module-chat` `rules.ts`. Tables are `sf_chat_*`. `defaultEnabled: false` until the ASN install turns the pack on.

The member route is `/messages`. A full thread composer is the next pass on this door; the rules the spec names are tested.
