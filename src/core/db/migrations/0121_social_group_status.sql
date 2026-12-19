-- Social group wizard G1: additive status draft|active on sf_social_groups.
-- Existing groups migrate as active. Application uniqueness for names — no unique index on name.
DO $$ BEGIN
  IF to_regclass('public.sf_social_groups') IS NOT NULL THEN
    ALTER TABLE "sf_social_groups" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'active' NOT NULL;
    UPDATE "sf_social_groups" SET "status" = 'active' WHERE "status" IS NULL OR "status" = '';
    CREATE INDEX IF NOT EXISTS "sf_social_groups_status_idx" ON "sf_social_groups" ("status");
  END IF;
END $$;
