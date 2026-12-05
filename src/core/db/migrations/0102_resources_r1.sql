CREATE TABLE "sf_resources_types" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"tracking" text DEFAULT 'individual' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"handover_document_required" boolean DEFAULT false NOT NULL,
	"size_options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sf_resources_items" (
	"id" text PRIMARY KEY NOT NULL,
	"type_id" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'in_stock' NOT NULL,
	"holder_kind" text DEFAULT '' NOT NULL,
	"holder_id" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sf_resources_depots" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sf_resources_types_key_uidx" ON "sf_resources_types" USING btree ("key");
--> statement-breakpoint
CREATE INDEX "sf_resources_types_enabled_idx" ON "sf_resources_types" USING btree ("enabled");
--> statement-breakpoint
CREATE INDEX "sf_resources_types_tracking_idx" ON "sf_resources_types" USING btree ("tracking");
--> statement-breakpoint
CREATE INDEX "sf_resources_items_type_idx" ON "sf_resources_items" USING btree ("type_id");
--> statement-breakpoint
CREATE INDEX "sf_resources_items_status_idx" ON "sf_resources_items" USING btree ("status");
--> statement-breakpoint
CREATE INDEX "sf_resources_items_holder_idx" ON "sf_resources_items" USING btree ("holder_kind","holder_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "sf_resources_depots_key_uidx" ON "sf_resources_depots" USING btree ("key");
