CREATE TABLE "sf_fleet_stations" (
	"id" text PRIMARY KEY NOT NULL,
	"short_name" text DEFAULT '' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sf_fleet_stations_published_idx" ON "sf_fleet_stations" USING btree ("published");
--> statement-breakpoint
CREATE INDEX "sf_fleet_stations_sort_idx" ON "sf_fleet_stations" USING btree ("sort_order");
--> statement-breakpoint
CREATE TABLE "sf_fleet_station_contacts" (
	"id" text PRIMARY KEY NOT NULL,
	"station_id" text NOT NULL,
	"role" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sf_fleet_station_contacts_station_idx" ON "sf_fleet_station_contacts" USING btree ("station_id");
--> statement-breakpoint
CREATE TABLE "sf_fleet_shift_types" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"manager_only" boolean DEFAULT false NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sf_fleet_shift_types_key_uidx" ON "sf_fleet_shift_types" USING btree ("key");
--> statement-breakpoint
CREATE INDEX "sf_fleet_shift_types_sort_idx" ON "sf_fleet_shift_types" USING btree ("sort_order");
--> statement-breakpoint
CREATE TABLE "sf_fleet_vehicles" (
	"id" text PRIMARY KEY NOT NULL,
	"station_id" text NOT NULL,
	"plate" text DEFAULT '' NOT NULL,
	"make" text DEFAULT '' NOT NULL,
	"model" text DEFAULT '' NOT NULL,
	"vin" text DEFAULT '' NOT NULL,
	"release_date" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'available' NOT NULL,
	"phone_label" text DEFAULT '' NOT NULL,
	"phone_last_four" text DEFAULT '' NOT NULL,
	"fuel_card_label" text DEFAULT '' NOT NULL,
	"fuel_card_last_four" text DEFAULT '' NOT NULL,
	"registration_media_id" text DEFAULT '' NOT NULL,
	"insurance_media_id" text DEFAULT '' NOT NULL,
	"coordinator_user_id" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sf_fleet_vehicles_station_idx" ON "sf_fleet_vehicles" USING btree ("station_id");
--> statement-breakpoint
CREATE INDEX "sf_fleet_vehicles_status_idx" ON "sf_fleet_vehicles" USING btree ("status");
--> statement-breakpoint
CREATE INDEX "sf_fleet_vehicles_plate_idx" ON "sf_fleet_vehicles" USING btree ("plate");
--> statement-breakpoint
CREATE TABLE "sf_fleet_vehicle_access" (
	"id" text PRIMARY KEY NOT NULL,
	"vehicle_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access" text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sf_fleet_vehicle_access_vehicle_user_uidx" ON "sf_fleet_vehicle_access" USING btree ("vehicle_id","user_id");
--> statement-breakpoint
CREATE INDEX "sf_fleet_vehicle_access_user_idx" ON "sf_fleet_vehicle_access" USING btree ("user_id");
--> statement-breakpoint
CREATE TABLE "sf_fleet_vehicle_managers" (
	"id" text PRIMARY KEY NOT NULL,
	"vehicle_id" text NOT NULL,
	"user_id" text DEFAULT '' NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sf_fleet_vehicle_managers_vehicle_idx" ON "sf_fleet_vehicle_managers" USING btree ("vehicle_id");
--> statement-breakpoint
CREATE TABLE "sf_fleet_own_vehicle" (
	"id" text PRIMARY KEY NOT NULL,
	"coordinator_user_id" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sf_fleet_own_vehicle_managers" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text DEFAULT '' NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sf_fleet_own_vehicle_managers_user_idx" ON "sf_fleet_own_vehicle_managers" USING btree ("user_id");
--> statement-breakpoint
CREATE TABLE "sf_fleet_shifts" (
	"id" text PRIMARY KEY NOT NULL,
	"date" text NOT NULL,
	"vehicle_id" text DEFAULT '' NOT NULL,
	"station_id" text NOT NULL,
	"driver_user_id" text NOT NULL,
	"shift_type_key" text NOT NULL,
	"status" text NOT NULL,
	"access" text NOT NULL,
	"requested_start" text NOT NULL,
	"confirmed_start" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sf_fleet_shifts_date_vehicle_idx" ON "sf_fleet_shifts" USING btree ("date","vehicle_id");
--> statement-breakpoint
CREATE INDEX "sf_fleet_shifts_date_driver_idx" ON "sf_fleet_shifts" USING btree ("date","driver_user_id");
--> statement-breakpoint
CREATE INDEX "sf_fleet_shifts_status_idx" ON "sf_fleet_shifts" USING btree ("status");
--> statement-breakpoint
CREATE INDEX "sf_fleet_shifts_station_idx" ON "sf_fleet_shifts" USING btree ("station_id");
