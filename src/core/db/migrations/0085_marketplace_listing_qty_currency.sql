-- Marketplace listing stock quantity + display currency (item price is not charged).
ALTER TABLE "sf_marketplace_listings" ADD COLUMN IF NOT EXISTS "currency" text DEFAULT 'HUF' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sf_marketplace_listings" ADD COLUMN IF NOT EXISTS "quantity" integer DEFAULT 1 NOT NULL;
