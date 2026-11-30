-- Social story text layers (E1). Overlay data only — Media file stays original.
ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "layers" jsonb DEFAULT '[]'::jsonb NOT NULL;
