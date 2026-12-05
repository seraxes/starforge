CREATE TABLE "sf_support_kinds" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"form_definition_id" text DEFAULT '' NOT NULL,
	"who_may_open" text DEFAULT 'both' NOT NULL,
	"due_hours" integer DEFAULT 24 NOT NULL,
	"status_label_new" text DEFAULT 'New' NOT NULL,
	"status_label_in_progress" text DEFAULT 'In progress' NOT NULL,
	"status_label_waiting" text DEFAULT 'Waiting' NOT NULL,
	"status_label_done" text DEFAULT 'Done' NOT NULL,
	"status_label_rejected" text DEFAULT 'Rejected' NOT NULL,
	"template_received_id" text DEFAULT '' NOT NULL,
	"template_answered_id" text DEFAULT '' NOT NULL,
	"template_closed_id" text DEFAULT '' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sf_support_kinds_key_uidx" ON "sf_support_kinds" USING btree ("key");
--> statement-breakpoint
CREATE INDEX "sf_support_kinds_enabled_idx" ON "sf_support_kinds" USING btree ("enabled");
--> statement-breakpoint
CREATE INDEX "sf_support_kinds_sort_idx" ON "sf_support_kinds" USING btree ("sort_order");
