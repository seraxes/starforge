CREATE TABLE IF NOT EXISTS "sf_onboarding_status_unlocks" (
	"id" text PRIMARY KEY NOT NULL,
	"from_status_id" text NOT NULL,
	"to_status_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_onboarding_status_unlocks_from_to_uidx" ON "sf_onboarding_status_unlocks" USING btree ("from_status_id","to_status_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_onboarding_status_unlocks_from_idx" ON "sf_onboarding_status_unlocks" USING btree ("from_status_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_onboarding_status_unlocks_to_idx" ON "sf_onboarding_status_unlocks" USING btree ("to_status_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_onboarding_open_steps" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"status_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_onboarding_open_steps_user_status_uidx" ON "sf_onboarding_open_steps" USING btree ("user_id","status_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_onboarding_open_steps_user_idx" ON "sf_onboarding_open_steps" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_onboarding_open_steps_status_idx" ON "sf_onboarding_open_steps" USING btree ("status_id");
