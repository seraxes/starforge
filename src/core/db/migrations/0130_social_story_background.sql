-- Color-canvas stories store an allowlisted background id. Photo / video rows stay null.
-- Skip when the parent table is absent (fresh database before 0110).
DO $$ BEGIN
  IF to_regclass('public.sf_social_stories') IS NOT NULL THEN
    ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "background" text;
  END IF;
END $$;
