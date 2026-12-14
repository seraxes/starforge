ALTER TABLE "sf_users" ADD COLUMN IF NOT EXISTS "verification_reminder_sent_at" timestamp with time zone;
