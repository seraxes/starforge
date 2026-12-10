-- Social page wizard slice 1: draft/active columns, handles, publish ledger.
-- Base sf_social_pages was historically pushed; skip ALTER when absent.
DO $$ BEGIN
  IF to_regclass('public.sf_social_pages') IS NOT NULL THEN
    ALTER TABLE "sf_social_pages" ADD COLUMN IF NOT EXISTS "avatar_media_id" text;
    ALTER TABLE "sf_social_pages" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'active' NOT NULL;
    ALTER TABLE "sf_social_pages" ADD COLUMN IF NOT EXISTS "category_id" text;
    ALTER TABLE "sf_social_pages" ADD COLUMN IF NOT EXISTS "discovery_exempt" boolean DEFAULT false NOT NULL;
    ALTER TABLE "sf_social_pages" ADD COLUMN IF NOT EXISTS "published_at" timestamp with time zone;
    ALTER TABLE "sf_social_pages" ADD COLUMN IF NOT EXISTS "handle_changed_at" timestamp with time zone;
    CREATE INDEX IF NOT EXISTS "sf_social_pages_status_idx" ON "sf_social_pages" ("status");
    CREATE INDEX IF NOT EXISTS "sf_social_pages_category_idx" ON "sf_social_pages" ("category_id");
    CREATE INDEX IF NOT EXISTS "sf_social_pages_avatar_media_idx" ON "sf_social_pages" ("avatar_media_id");

    -- Grandfather every page that already existed when this migration runs.
    UPDATE "sf_social_pages" SET "discovery_exempt" = true;
  END IF;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_handles" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"entity_id" text NOT NULL,
	"handle" text NOT NULL,
	"status" text NOT NULL,
	"requester_user_id" text NOT NULL,
	"decided_by_user_id" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_handles_kind_handle_hold_uidx"
  ON "sf_social_handles" ("kind", "handle")
  WHERE "status" IN ('pending', 'active', 'retired');
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_handles_kind_entity_pending_uidx"
  ON "sf_social_handles" ("kind", "entity_id")
  WHERE "status" = 'pending';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_handles_entity_idx" ON "sf_social_handles" ("kind", "entity_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_handles_status_idx" ON "sf_social_handles" ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_handles_requester_idx" ON "sf_social_handles" ("requester_user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_page_publish_events" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"page_id" text NOT NULL,
	"published_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_page_publish_events_user_published_idx"
  ON "sf_social_page_publish_events" ("user_id", "published_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_page_publish_events_page_idx"
  ON "sf_social_page_publish_events" ("page_id");
--> statement-breakpoint
-- Backfill one active page handle per existing non-empty, non-id-shaped slug.
DO $$ BEGIN
  IF to_regclass('public.sf_social_pages') IS NOT NULL
     AND to_regclass('public.sf_social_handles') IS NOT NULL THEN
    INSERT INTO "sf_social_handles" (
      "id",
      "kind",
      "entity_id",
      "handle",
      "status",
      "requester_user_id",
      "created_at",
      "updated_at"
    )
    SELECT
      'page-handle:' || p."id",
      'page',
      p."id",
      lower(trim(p."slug")),
      'active',
      p."owner_user_id",
      COALESCE(p."created_at", now()),
      COALESCE(p."updated_at", now())
    FROM "sf_social_pages" p
    WHERE trim(p."slug") <> ''
      AND lower(trim(p."slug")) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      AND NOT EXISTS (
        SELECT 1
        FROM "sf_social_handles" h
        WHERE h."kind" = 'page'
          AND h."handle" = lower(trim(p."slug"))
          AND h."status" IN ('pending', 'active', 'retired')
      );
  END IF;
END $$;
