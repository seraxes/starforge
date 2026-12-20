-- Chat slice 6b: one attachment row per media id.
CREATE UNIQUE INDEX IF NOT EXISTS "sf_chat_attachments_media_uidx" ON "sf_chat_attachments" ("media_id");
