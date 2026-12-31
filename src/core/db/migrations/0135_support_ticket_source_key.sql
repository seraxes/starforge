-- Support S7: store the import identity on sf_support_tickets.
ALTER TABLE "sf_support_tickets" ADD COLUMN IF NOT EXISTS "source_key" text DEFAULT '' NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_support_tickets_source_key_uidx" ON "sf_support_tickets" ("source_key") WHERE "source_key" <> '';
