-- Member reports share sf_social_reports. A row names exactly one of a post, a story, or a member.
-- Skip when the table is absent so later migrations still run.
DO $$ BEGIN
  IF to_regclass('public.sf_social_reports') IS NOT NULL THEN
    ALTER TABLE "sf_social_reports" ADD COLUMN IF NOT EXISTS "target_user_id" text;
    ALTER TABLE "sf_social_reports" DROP CONSTRAINT IF EXISTS "sf_social_reports_target_chk";
    ALTER TABLE "sf_social_reports" ADD CONSTRAINT "sf_social_reports_target_chk"
      CHECK (num_nonnulls("post_id", "story_id", "target_user_id") = 1);
    CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_reports_open_reporter_target_uidx"
      ON "sf_social_reports" ("reporter_user_id", "target_user_id")
      WHERE "status" = 'open' AND "target_user_id" IS NOT NULL;
  END IF;
END $$;
