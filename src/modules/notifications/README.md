# product:notifications

In-app bell. Social and Chat do not store the queue. They call `recordNotificationThroughDoor` on `notifications-api-server`. Email stays Email Manager. A missing preference leaves both channels on. Opt-out of email suppresses that trigger. Realtime payloads are `{ id }` on `user:{id}`.

Kinds: `friend.requested`, `comment`, `reaction`, `mention`, `chat.message`.

`defaultEnabled: false` until the ASN install turns it on.
