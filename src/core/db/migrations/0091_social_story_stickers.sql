-- Lottie stickers placed on a story. The animation file stays in Media.
ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "stickers" jsonb DEFAULT '[]'::jsonb NOT NULL;
