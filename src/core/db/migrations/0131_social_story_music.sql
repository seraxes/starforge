-- One licensed catalog track on a story. The preview URL is not stored.
-- Skip when the parent table is absent (fresh database before 0110).
DO $$ BEGIN
  IF to_regclass('public.sf_social_stories') IS NOT NULL THEN
    ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "music_provider" text;
    ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "music_track_id" text;
    ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "music_title" text;
    ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "music_artist" text;
  END IF;
END $$;
