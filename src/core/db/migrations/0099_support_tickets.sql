CREATE TABLE "sf_support_tickets" (
	"id" text PRIMARY KEY NOT NULL,
	"kind_key" text NOT NULL,
	"requester_user_id" text NOT NULL,
	"opened_by_user_id" text NOT NULL,
	"subject_kind" text DEFAULT '' NOT NULL,
	"subject_id" text DEFAULT '' NOT NULL,
	"subject_label" text DEFAULT '' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"form_submission_id" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"assignee_user_id" text DEFAULT '' NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"due_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"resolution_note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sf_support_tickets_requester_idx" ON "sf_support_tickets" USING btree ("requester_user_id");
--> statement-breakpoint
CREATE INDEX "sf_support_tickets_kind_idx" ON "sf_support_tickets" USING btree ("kind_key");
--> statement-breakpoint
CREATE INDEX "sf_support_tickets_status_idx" ON "sf_support_tickets" USING btree ("status");
--> statement-breakpoint
CREATE INDEX "sf_support_tickets_created_idx" ON "sf_support_tickets" USING btree ("created_at");
