-- Events frontend manage slice 9: membership book levels and awards.
CREATE TABLE IF NOT EXISTS "sf_event_membership_levels" (
	"id" text PRIMARY KEY NOT NULL,
	"book_id" text NOT NULL,
	"threshold" integer DEFAULT 1 NOT NULL,
	"badge_title" text DEFAULT '' NOT NULL,
	"badge_media_id" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sf_event_membership_levels" ADD CONSTRAINT "sf_event_membership_levels_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."sf_event_membership_books"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_event_membership_levels_book_id_idx" ON "sf_event_membership_levels" USING btree ("book_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_event_membership_levels_threshold_idx" ON "sf_event_membership_levels" USING btree ("book_id","threshold");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_event_membership_awards" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"book_id" text NOT NULL,
	"level_id" text NOT NULL,
	"awarded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sf_event_membership_awards" ADD CONSTRAINT "sf_event_membership_awards_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."sf_event_membership_books"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sf_event_membership_awards" ADD CONSTRAINT "sf_event_membership_awards_level_id_fk" FOREIGN KEY ("level_id") REFERENCES "public"."sf_event_membership_levels"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_event_membership_awards_user_book_level_uidx" ON "sf_event_membership_awards" USING btree ("user_id","book_id","level_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_event_membership_awards_user_id_idx" ON "sf_event_membership_awards" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_event_membership_awards_book_id_idx" ON "sf_event_membership_awards" USING btree ("book_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_event_membership_awards_level_id_idx" ON "sf_event_membership_awards" USING btree ("level_id");
