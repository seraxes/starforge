CREATE TABLE IF NOT EXISTS "sf_notifications" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "kind" text NOT NULL,
  "source_module" text NOT NULL,
  "source_id" text NOT NULL,
  "read_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_notifications_user_idx" ON "sf_notifications" ("user_id", "created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_notifications_source_uidx" ON "sf_notifications" ("user_id", "kind", "source_module", "source_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_notification_prefs" (
  "user_id" text NOT NULL,
  "kind" text NOT NULL,
  "in_app" boolean DEFAULT true NOT NULL,
  "email" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_notification_prefs_user_kind_uidx" ON "sf_notification_prefs" ("user_id", "kind");
