-- Chat slice 4: report resolve time. Snapshot stays on the existing sf_chat_reports row until resolve clears it.
ALTER TABLE "sf_chat_reports" ADD COLUMN IF NOT EXISTS "resolved_at" timestamp with time zone;
