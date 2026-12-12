ALTER TABLE "sf_onboarding_events" ADD COLUMN IF NOT EXISTS "instructor_user_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_onboarding_events_instructor_idx" ON "sf_onboarding_events" USING btree ("instructor_user_id");--> statement-breakpoint
ALTER TABLE "sf_onboarding_trainer_slots" ADD COLUMN IF NOT EXISTS "event_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_onboarding_trainer_slots_event_idx" ON "sf_onboarding_trainer_slots" USING btree ("event_id");
