-- Social group wizard G2: wall policy on groups; group-scoped hold on posts.
-- Existing groups stay not_moderated. Do not reuse pending_review for the group hold.
DO $$ BEGIN
  IF to_regclass('public.sf_social_groups') IS NOT NULL THEN
    ALTER TABLE "sf_social_groups" ADD COLUMN IF NOT EXISTS "moderation" text DEFAULT 'not_moderated' NOT NULL;
    UPDATE "sf_social_groups" SET "moderation" = 'not_moderated' WHERE "moderation" IS NULL OR "moderation" = '';
  END IF;
  IF to_regclass('public.sf_social_posts') IS NOT NULL THEN
    ALTER TABLE "sf_social_posts" ADD COLUMN IF NOT EXISTS "group_hold" boolean DEFAULT false NOT NULL;
    ALTER TABLE "sf_social_posts" ADD COLUMN IF NOT EXISTS "group_moderator_hidden" boolean DEFAULT false NOT NULL;
  END IF;
END $$;
