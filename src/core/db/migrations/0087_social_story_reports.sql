-- Story reports share sf_social_reports. A row names a post or a story.
ALTER TABLE "sf_social_reports" ALTER COLUMN "post_id" DROP NOT NULL;
ALTER TABLE "sf_social_reports" ADD COLUMN IF NOT EXISTS "story_id" text;
ALTER TABLE "sf_social_reports" DROP CONSTRAINT IF EXISTS "sf_social_reports_target_chk";
ALTER TABLE "sf_social_reports" ADD CONSTRAINT "sf_social_reports_target_chk"
  CHECK ("post_id" IS NOT NULL OR "story_id" IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_reports_open_reporter_story_uidx"
  ON "sf_social_reports" ("reporter_user_id", "story_id")
  WHERE "status" = 'open' AND "story_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "sf_social_reports_story_idx" ON "sf_social_reports" ("story_id");
