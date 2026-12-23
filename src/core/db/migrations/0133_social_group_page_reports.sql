-- Group and page reports share sf_social_reports. A row names exactly one of a post, a story, a member, a group, or a page.
-- Skip when the table is absent so later migrations still run.
DO $$ BEGIN
  IF to_regclass('public.sf_social_reports') IS NOT NULL THEN
    ALTER TABLE "sf_social_reports" ADD COLUMN IF NOT EXISTS "group_id" text;
    ALTER TABLE "sf_social_reports" ADD COLUMN IF NOT EXISTS "page_id" text;
    ALTER TABLE "sf_social_reports" DROP CONSTRAINT IF EXISTS "sf_social_reports_target_chk";
    ALTER TABLE "sf_social_reports" ADD CONSTRAINT "sf_social_reports_target_chk"
      CHECK (num_nonnulls("post_id", "story_id", "target_user_id", "group_id", "page_id") = 1);
    CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_reports_open_reporter_group_uidx"
      ON "sf_social_reports" ("reporter_user_id", "group_id")
      WHERE "status" = 'open' AND "group_id" IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_reports_open_reporter_page_uidx"
      ON "sf_social_reports" ("reporter_user_id", "page_id")
      WHERE "status" = 'open' AND "page_id" IS NOT NULL;
    CREATE INDEX IF NOT EXISTS "sf_social_reports_group_idx" ON "sf_social_reports" ("group_id");
    CREATE INDEX IF NOT EXISTS "sf_social_reports_page_idx" ON "sf_social_reports" ("page_id");
  END IF;
END $$;
