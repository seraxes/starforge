-- Events frontend manage slice 5: organizer media folders.
ALTER TABLE "sf_media_categories" ADD COLUMN IF NOT EXISTS "owner_user_id" text DEFAULT '' NOT NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "sf_media_categories_slug_idx";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_media_categories_owner_slug_idx" ON "sf_media_categories" USING btree ("owner_user_id", "slug");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_media_categories_owner_user_id_idx" ON "sf_media_categories" USING btree ("owner_user_id");
