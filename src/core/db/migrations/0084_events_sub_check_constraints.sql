-- product:events — DB CHECK mirrors registration-status.ts invariants.
ALTER TABLE "sf_event_registrations" ADD CONSTRAINT "sf_event_registrations_status_valid" CHECK ("status" IN ('registered', 'pending', 'waitlisted', 'pending_payment', 'cancelled'));
--> statement-breakpoint
ALTER TABLE "sf_event_registrations" ADD CONSTRAINT "sf_event_registrations_guests_positive" CHECK ("guests" >= 1);
--> statement-breakpoint
-- product:subscriptions — DB CHECK mirrors types.ts + lifecycle-math.ts invariants.
ALTER TABLE "sf_sub_periods" ADD CONSTRAINT "sf_sub_periods_status_valid" CHECK ("status" IN ('active', 'expired', 'refunded'));
--> statement-breakpoint
ALTER TABLE "sf_sub_periods" ADD CONSTRAINT "sf_sub_periods_ends_after_starts" CHECK ("ends_at" >= "starts_at");
--> statement-breakpoint
ALTER TABLE "sf_sub_periods" ADD CONSTRAINT "sf_sub_periods_source_valid" CHECK ("source" IN ('purchase', 'admin_comp', 'free', 'trial', 'upgrade'));
--> statement-breakpoint
ALTER TABLE "sf_sub_seats" ADD CONSTRAINT "sf_sub_seats_role_valid" CHECK ("role" IN ('admin', 'member'));
--> statement-breakpoint
ALTER TABLE "sf_sub_upgrade_paths" ADD CONSTRAINT "sf_sub_upgrade_paths_credit_mode_valid" CHECK ("credit_mode" IN ('prorate', 'full'));
--> statement-breakpoint
ALTER TABLE "sf_sub_plans" ADD CONSTRAINT "sf_sub_plans_billing_period_valid" CHECK ("billing_period" IN ('day', 'week', 'month', 'year', 'lifetime'));
--> statement-breakpoint
ALTER TABLE "sf_sub_plans" ADD CONSTRAINT "sf_sub_plans_billing_interval_positive" CHECK ("billing_interval_count" >= 1);