-- Events frontend manage slice 4: venue kind + owner.
ALTER TABLE "sf_venues" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'venue' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sf_venues" ADD COLUMN IF NOT EXISTS "owner_user_id" text DEFAULT '' NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_venues_kind_idx" ON "sf_venues" USING btree ("kind");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_venues_owner_user_id_idx" ON "sf_venues" USING btree ("owner_user_id");
--> statement-breakpoint
-- Existing rows stay site venues.
UPDATE "sf_venues"
SET "kind" = 'venue'
WHERE coalesce("kind", '') = ''
   OR "kind" NOT IN ('venue', 'field', 'avenue');
