CREATE TABLE "sf_resources_movements" (
	"id" text PRIMARY KEY NOT NULL,
	"item_id" text NOT NULL,
	"type_id" text NOT NULL,
	"kind" text NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"holder_kind" text DEFAULT '' NOT NULL,
	"holder_id" text DEFAULT '' NOT NULL,
	"actor_user_id" text DEFAULT '' NOT NULL,
	"document_link_id" text DEFAULT '' NOT NULL,
	"ticket_id" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sf_resources_movements_item_idx" ON "sf_resources_movements" USING btree ("item_id");
--> statement-breakpoint
CREATE INDEX "sf_resources_movements_type_idx" ON "sf_resources_movements" USING btree ("type_id");
--> statement-breakpoint
CREATE INDEX "sf_resources_movements_holder_idx" ON "sf_resources_movements" USING btree ("holder_kind","holder_id");
--> statement-breakpoint
CREATE INDEX "sf_resources_movements_created_idx" ON "sf_resources_movements" USING btree ("created_at");
