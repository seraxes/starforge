-- Social story effect preset (E2). CSS filter on the media element only — Media file stays original.
ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "effect" text;
