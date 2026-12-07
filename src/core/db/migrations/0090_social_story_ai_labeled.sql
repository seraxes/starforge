-- Social story AI disclosure flag (E4). Author toggle only — not a generator.
-- Base table was historically pushed, not created by an earlier migration.
-- Skip the additive column when the table is absent (fresh database).
DO $$ BEGIN
  IF to_regclass('public.sf_social_stories') IS NOT NULL THEN
    ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "ai_labeled" boolean DEFAULT false NOT NULL;
  END IF;
END $$;
