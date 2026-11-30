-- Social story AI disclosure flag (E4). Author toggle only — not a generator.
ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "ai_labeled" boolean DEFAULT false NOT NULL;
