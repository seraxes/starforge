-- Media video: store delivery duration on library assets.
ALTER TABLE "sf_media_assets" ADD COLUMN IF NOT EXISTS "duration_ms" integer;
