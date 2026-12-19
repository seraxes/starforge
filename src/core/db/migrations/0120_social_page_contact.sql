-- Social page wizard P1: contact columns on sf_social_pages.
-- Application uniqueness for names — no unique index on name.
DO $$ BEGIN
  IF to_regclass('public.sf_social_pages') IS NOT NULL THEN
    ALTER TABLE "sf_social_pages" ADD COLUMN IF NOT EXISTS "email" text DEFAULT '' NOT NULL;
    ALTER TABLE "sf_social_pages" ADD COLUMN IF NOT EXISTS "telephone" text DEFAULT '' NOT NULL;
    ALTER TABLE "sf_social_pages" ADD COLUMN IF NOT EXISTS "website" text DEFAULT '' NOT NULL;
    ALTER TABLE "sf_social_pages" ADD COLUMN IF NOT EXISTS "whatsapp" text DEFAULT '' NOT NULL;
    ALTER TABLE "sf_social_pages" ADD COLUMN IF NOT EXISTS "tiktok" text DEFAULT '' NOT NULL;
    ALTER TABLE "sf_social_pages" ADD COLUMN IF NOT EXISTS "instagram" text DEFAULT '' NOT NULL;
  END IF;
END $$;
