CREATE TABLE "sf_fleet_leave" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"date" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sf_fleet_leave_user_date_uidx" ON "sf_fleet_leave" USING btree ("user_id","date");
--> statement-breakpoint
CREATE INDEX "sf_fleet_leave_date_idx" ON "sf_fleet_leave" USING btree ("date");
--> statement-breakpoint
CREATE TABLE "sf_fleet_holidays" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"month" integer DEFAULT 0 NOT NULL,
	"day" integer DEFAULT 0 NOT NULL,
	"once_date" text DEFAULT '' NOT NULL,
	"easter_offset" integer DEFAULT 0 NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sf_fleet_holidays_kind_idx" ON "sf_fleet_holidays" USING btree ("kind");
--> statement-breakpoint
CREATE TABLE "sf_fleet_rental_companies" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sf_fleet_rental_companies_published_idx" ON "sf_fleet_rental_companies" USING btree ("published");
--> statement-breakpoint
CREATE TABLE "sf_fleet_rentals" (
	"id" text PRIMARY KEY NOT NULL,
	"vehicle_id" text NOT NULL,
	"company_id" text NOT NULL,
	"date" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sf_fleet_rentals_vehicle_date_uidx" ON "sf_fleet_rentals" USING btree ("vehicle_id","date");
--> statement-breakpoint
CREATE INDEX "sf_fleet_rentals_date_idx" ON "sf_fleet_rentals" USING btree ("date");
--> statement-breakpoint
CREATE INDEX "sf_fleet_rentals_company_idx" ON "sf_fleet_rentals" USING btree ("company_id");
--> statement-breakpoint
CREATE TABLE "sf_fleet_home_run_claims" (
	"id" text PRIMARY KEY NOT NULL,
	"shift_id" text NOT NULL,
	"took_user_id" text NOT NULL,
	"return_user_id" text NOT NULL,
	"return_date" text NOT NULL,
	"leg1_km" integer DEFAULT 0 NOT NULL,
	"leg1_free_km" integer DEFAULT 0 NOT NULL,
	"leg1_rate" integer DEFAULT 120 NOT NULL,
	"leg1_amount" integer DEFAULT 0 NOT NULL,
	"leg2_km" integer DEFAULT 0 NOT NULL,
	"leg2_free_km" integer DEFAULT 0 NOT NULL,
	"leg2_rate" integer DEFAULT 120 NOT NULL,
	"leg2_amount" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sf_fleet_home_run_claims_shift_uidx" ON "sf_fleet_home_run_claims" USING btree ("shift_id");
--> statement-breakpoint
CREATE INDEX "sf_fleet_home_run_claims_status_idx" ON "sf_fleet_home_run_claims" USING btree ("status");
