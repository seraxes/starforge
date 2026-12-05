ALTER TABLE "sf_onboarding_statuses" ADD COLUMN IF NOT EXISTS "who_may_edit" text DEFAULT 'both' NOT NULL;
