-- Events frontend manage slice 1: organizer owner + standing manager team.
ALTER TABLE "sf_events" ADD COLUMN IF NOT EXISTS "organizer_user_id" text DEFAULT '' NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_events_organizer_user_id_idx" ON "sf_events" USING btree ("organizer_user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_event_organizer_managers" (
	"organizer_user_id" text NOT NULL,
	"manager_user_id" text NOT NULL,
	CONSTRAINT "sf_event_organizer_managers_pk" PRIMARY KEY("organizer_user_id","manager_user_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_event_organizer_managers_manager_idx" ON "sf_event_organizer_managers" USING btree ("manager_user_id");
--> statement-breakpoint
-- Backfill owner from the first managerUserIds entry when the row has no organizer.
UPDATE "sf_events"
SET "organizer_user_id" = trim(both FROM ("manager_user_ids"->>0))
WHERE coalesce("organizer_user_id", '') = ''
  AND jsonb_typeof("manager_user_ids") = 'array'
  AND jsonb_array_length("manager_user_ids") > 0
  AND coalesce(trim(both FROM ("manager_user_ids"->>0)), '') <> '';
--> statement-breakpoint
-- Copy existing managerUserIds onto that organizer's standing team.
INSERT INTO "sf_event_organizer_managers" ("organizer_user_id", "manager_user_id")
SELECT DISTINCT e."organizer_user_id", trim(both FROM mgr.manager_id)
FROM "sf_events" e
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE
    WHEN jsonb_typeof(e."manager_user_ids") = 'array' THEN e."manager_user_ids"
    ELSE '[]'::jsonb
  END
) AS mgr(manager_id)
WHERE coalesce(e."organizer_user_id", '') <> ''
  AND coalesce(trim(both FROM mgr.manager_id), '') <> ''
ON CONFLICT DO NOTHING;
