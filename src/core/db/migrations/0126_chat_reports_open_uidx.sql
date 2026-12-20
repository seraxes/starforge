-- Chat audit: one open report per reporter and message.
-- Older duplicate open rows resolve first (snapshot cleared), keeping the earliest.
UPDATE "sf_chat_reports" AS r
SET "status" = 'resolved', "snapshot" = '[]', "resolved_at" = now()
WHERE r."status" = 'open'
  AND EXISTS (
    SELECT 1 FROM "sf_chat_reports" AS e
    WHERE e."status" = 'open'
      AND e."reporter_id" = r."reporter_id"
      AND e."message_id" = r."message_id"
      AND (e."created_at" < r."created_at" OR (e."created_at" = r."created_at" AND e."id" < r."id"))
  );
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_chat_reports_open_uidx" ON "sf_chat_reports" ("reporter_id", "message_id") WHERE "status" = 'open';
