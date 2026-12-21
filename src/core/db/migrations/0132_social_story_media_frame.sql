-- Cover frame for a story photo or video. The Media file stays the original.
-- media_scale 1 fills the frame. media_x / media_y are the focal point (0..1).
-- Skip when the parent table is absent (fresh database before 0110).
DO $$ BEGIN
  IF to_regclass('public.sf_social_stories') IS NOT NULL THEN
    ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "media_scale" double precision NOT NULL DEFAULT 1;
    ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "media_x" double precision NOT NULL DEFAULT 0.5;
    ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "media_y" double precision NOT NULL DEFAULT 0.5;
  END IF;
END $$;
