ALTER TABLE "sf_onboarding_statuses" ADD COLUMN IF NOT EXISTS "required_field_keys" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "sf_onboarding_statuses" ADD COLUMN IF NOT EXISTS "step_color" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sf_onboarding_statuses" ADD COLUMN IF NOT EXISTS "waits_for_required_icons" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_onboarding_required_approvals" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"field_key" text NOT NULL,
	"approved_by_user_id" text DEFAULT '' NOT NULL,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_onboarding_required_approvals_user_field_uidx" ON "sf_onboarding_required_approvals" USING btree ("user_id","field_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_onboarding_required_approvals_user_idx" ON "sf_onboarding_required_approvals" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_onboarding_required_approvals_field_idx" ON "sf_onboarding_required_approvals" USING btree ("field_key");
