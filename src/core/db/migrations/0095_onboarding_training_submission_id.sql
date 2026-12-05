ALTER TABLE "sf_onboarding_training_reports" ADD COLUMN IF NOT EXISTS "submission_id" text DEFAULT '' NOT NULL;
