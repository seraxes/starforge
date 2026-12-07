-- Lottie stickers placed on a story. The animation file stays in Media.
-- Base table was historically pushed, not created by an earlier migration.
-- Skip the additive column when the table is absent (fresh database).
DO $$ BEGIN
  IF to_regclass('public.sf_social_stories') IS NOT NULL THEN
    ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "stickers" jsonb DEFAULT '[]'::jsonb NOT NULL;
  END IF;
END $$;
