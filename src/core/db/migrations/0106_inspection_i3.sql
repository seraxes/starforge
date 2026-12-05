CREATE TABLE "sf_inspection_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"template_key" text NOT NULL,
	"subject_kind" text DEFAULT '' NOT NULL,
	"subject_id" text DEFAULT '' NOT NULL,
	"subject_label" text DEFAULT '' NOT NULL,
	"inspector_user_id" text DEFAULT '' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"result" text DEFAULT 'incomplete' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sf_inspection_results" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"item_id" text NOT NULL,
	"value" text DEFAULT '' NOT NULL,
	"media_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ticket_id" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sf_inspection_runs_template_key_idx" ON "sf_inspection_runs" USING btree ("template_key");
--> statement-breakpoint
CREATE INDEX "sf_inspection_runs_subject_idx" ON "sf_inspection_runs" USING btree ("template_key","subject_kind","subject_id");
--> statement-breakpoint
CREATE INDEX "sf_inspection_runs_result_idx" ON "sf_inspection_runs" USING btree ("result");
--> statement-breakpoint
CREATE INDEX "sf_inspection_runs_inspector_idx" ON "sf_inspection_runs" USING btree ("inspector_user_id");
--> statement-breakpoint
CREATE INDEX "sf_inspection_results_run_idx" ON "sf_inspection_results" USING btree ("run_id");
--> statement-breakpoint
CREATE INDEX "sf_inspection_results_item_idx" ON "sf_inspection_results" USING btree ("item_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "sf_inspection_results_run_item_uidx" ON "sf_inspection_results" USING btree ("run_id","item_id");
