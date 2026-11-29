-- product:payments — DB CHECK mirrors coupon-rules + order idempotency invariants.
ALTER TABLE "sf_pay_coupons" ADD CONSTRAINT "sf_pay_coupons_used_count_nonneg" CHECK ("used_count" >= 0);
--> statement-breakpoint
ALTER TABLE "sf_pay_coupons" ADD CONSTRAINT "sf_pay_coupons_usage_limit_positive" CHECK ("usage_limit" IS NULL OR "usage_limit" >= 1);
--> statement-breakpoint
ALTER TABLE "sf_pay_coupons" ADD CONSTRAINT "sf_pay_coupons_used_within_limit" CHECK ("usage_limit" IS NULL OR "used_count" <= "usage_limit");
--> statement-breakpoint
ALTER TABLE "sf_pay_coupons" ADD CONSTRAINT "sf_pay_coupons_discount_mode_valid" CHECK ("discount_mode" IN ('amount', 'percent'));
--> statement-breakpoint
ALTER TABLE "sf_pay_coupon_redemptions" ADD CONSTRAINT "sf_pay_coupon_redemptions_discount_minor_nonneg" CHECK ("discount_minor" >= 0);
--> statement-breakpoint
ALTER TABLE "sf_pay_orders" ADD CONSTRAINT "sf_pay_orders_idempotency_key_nonempty" CHECK (btrim("idempotency_key") <> '');