CREATE TABLE "sf_inspection_templates" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"subject_kind" text DEFAULT '' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sf_inspection_items" (
	"id" text PRIMARY KEY NOT NULL,
	"template_id" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"response" text DEFAULT 'pass_fail' NOT NULL,
	"required" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sf_inspection_templates_key_uidx" ON "sf_inspection_templates" USING btree ("key");
--> statement-breakpoint
CREATE INDEX "sf_inspection_templates_enabled_idx" ON "sf_inspection_templates" USING btree ("enabled");
--> statement-breakpoint
CREATE INDEX "sf_inspection_templates_subject_kind_idx" ON "sf_inspection_templates" USING btree ("subject_kind");
--> statement-breakpoint
CREATE INDEX "sf_inspection_items_template_idx" ON "sf_inspection_items" USING btree ("template_id");
--> statement-breakpoint
CREATE INDEX "sf_inspection_items_template_order_idx" ON "sf_inspection_items" USING btree ("template_id","sort_order");
