-- Social group wizard G3: rank ACL flags, seed ids, sticky pin, comment group hide.
-- Existing can_manage_members ranks get Recruit and Remove member.
-- Existing groups that already have ranks are marked seeded so they keep those ranks.
DO $$ BEGIN
  IF to_regclass('public.sf_social_groups') IS NOT NULL THEN
    ALTER TABLE "sf_social_groups" ADD COLUMN IF NOT EXISTS "ranks_seeded_at" timestamp with time zone;
  END IF;
  IF to_regclass('public.sf_social_group_ranks') IS NOT NULL THEN
    ALTER TABLE "sf_social_group_ranks" ADD COLUMN IF NOT EXISTS "can_set_rank" boolean DEFAULT false NOT NULL;
    ALTER TABLE "sf_social_group_ranks" ADD COLUMN IF NOT EXISTS "assignable_rank_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;
    ALTER TABLE "sf_social_group_ranks" ADD COLUMN IF NOT EXISTS "can_recruit" boolean DEFAULT false NOT NULL;
    ALTER TABLE "sf_social_group_ranks" ADD COLUMN IF NOT EXISTS "can_remove_member" boolean DEFAULT false NOT NULL;
    ALTER TABLE "sf_social_group_ranks" ADD COLUMN IF NOT EXISTS "can_set_sticky" boolean DEFAULT false NOT NULL;
    ALTER TABLE "sf_social_group_ranks" ADD COLUMN IF NOT EXISTS "can_moderate_group" boolean DEFAULT false NOT NULL;
    ALTER TABLE "sf_social_group_ranks" ADD COLUMN IF NOT EXISTS "can_create_albums" boolean DEFAULT false NOT NULL;
    ALTER TABLE "sf_social_group_ranks" ADD COLUMN IF NOT EXISTS "seed_id" text;
    UPDATE "sf_social_group_ranks"
      SET "can_recruit" = true, "can_remove_member" = true
      WHERE "can_manage_members" = true;
    IF to_regclass('public.sf_social_groups') IS NOT NULL THEN
      UPDATE "sf_social_groups" AS g
        SET "ranks_seeded_at" = COALESCE(g."ranks_seeded_at", now())
        WHERE g."ranks_seeded_at" IS NULL
          AND EXISTS (
            SELECT 1 FROM "sf_social_group_ranks" AS r WHERE r."group_id" = g."id"
          );
    END IF;
  END IF;
  IF to_regclass('public.sf_social_posts') IS NOT NULL THEN
    ALTER TABLE "sf_social_posts" ADD COLUMN IF NOT EXISTS "is_sticky" boolean DEFAULT false NOT NULL;
    CREATE INDEX IF NOT EXISTS "sf_social_posts_sticky_idx" ON "sf_social_posts" ("group_id", "is_sticky");
  END IF;
  IF to_regclass('public.sf_social_comments') IS NOT NULL THEN
    ALTER TABLE "sf_social_comments" ADD COLUMN IF NOT EXISTS "group_moderator_hidden" boolean DEFAULT false NOT NULL;
  END IF;
END $$;
