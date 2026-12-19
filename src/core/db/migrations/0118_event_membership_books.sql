-- Events frontend manage slice 8: organizer membership books and discount rules.
CREATE TABLE IF NOT EXISTS "sf_event_membership_books" (
	"id" text PRIMARY KEY NOT NULL,
	"organizer_user_id" text DEFAULT '' NOT NULL,
	"title" text DEFAULT 'Untitled book' NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_event_membership_books_organizer_user_id_idx" ON "sf_event_membership_books" USING btree ("organizer_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_event_membership_books_published_idx" ON "sf_event_membership_books" USING btree ("published");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_event_membership_rules" (
	"id" text PRIMARY KEY NOT NULL,
	"book_id" text NOT NULL,
	"kind" text DEFAULT 'all' NOT NULL,
	"scope_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mode" text DEFAULT 'amount' NOT NULL,
	"value" integer DEFAULT 0 NOT NULL,
	"bands" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sf_event_membership_rules" ADD CONSTRAINT "sf_event_membership_rules_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."sf_event_membership_books"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_event_membership_rules_book_id_idx" ON "sf_event_membership_rules" USING btree ("book_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_event_membership_rules_kind_idx" ON "sf_event_membership_rules" USING btree ("kind");
