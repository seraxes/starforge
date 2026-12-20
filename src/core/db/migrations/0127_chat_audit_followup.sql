-- Chat audit follow-up: keep the reported sender after the snapshot is cleared,
-- and mark existing Chat files private. Object ACL and URL rewrite run after migrate.
ALTER TABLE "sf_chat_reports" ADD COLUMN IF NOT EXISTS "sender_id" text DEFAULT '' NOT NULL;
--> statement-breakpoint
UPDATE "sf_chat_reports" AS r
SET "sender_id" = COALESCE((
  SELECT elem->>'senderId'
  FROM json_array_elements(
    CASE
      WHEN r."snapshot" IS NULL OR btrim(r."snapshot") = '' THEN '[]'::json
      ELSE r."snapshot"::json
    END
  ) AS elem
  WHERE elem->>'id' = r."message_id"
  LIMIT 1
), '')
WHERE r."sender_id" = '';
--> statement-breakpoint
UPDATE "sf_media_assets" AS a
SET "private" = true
WHERE EXISTS (
  SELECT 1 FROM "sf_media_owners" AS o
  WHERE o."media_id" = a."id"
    AND o."context" IN ('chat-draft', 'chat-bound')
);
