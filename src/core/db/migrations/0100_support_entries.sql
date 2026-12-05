CREATE TABLE "sf_support_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"ticket_id" text NOT NULL,
	"author_user_id" text NOT NULL,
	"type" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"media_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sf_support_entries_ticket_idx" ON "sf_support_entries" USING btree ("ticket_id");
--> statement-breakpoint
CREATE INDEX "sf_support_entries_created_idx" ON "sf_support_entries" USING btree ("created_at");
