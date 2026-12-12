-- product:social base tables that were historically created only via local
-- drizzle push / snapshots. Later additive migrations (0078–0108) skip when
-- the parent table is absent, so a migrate-only install never got posts,
-- friendships, groups, pages, stories, etc. CREATE IF NOT EXISTS is safe on
-- DBs that already pushed. Tables already created in 0079/0080/0089/0108 are
-- omitted here.
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_friendships" (
	"id" text PRIMARY KEY NOT NULL,
	"requester_id" text NOT NULL,
	"addressee_id" text NOT NULL,
	"pair_low" text NOT NULL,
	"pair_high" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"blocked_by" text,
	"blocked_by_other" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_friendships_pair_uidx" ON "sf_social_friendships" USING btree ("pair_low","pair_high");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_friendships_requester_idx" ON "sf_social_friendships" USING btree ("requester_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_friendships_addressee_idx" ON "sf_social_friendships" USING btree ("addressee_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_friendships_status_idx" ON "sf_social_friendships" USING btree ("status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_posts" (
	"id" text PRIMARY KEY NOT NULL,
	"author_user_id" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"kind" text DEFAULT 'text' NOT NULL,
	"audience" text DEFAULT 'friends' NOT NULL,
	"group_id" text,
	"page_id" text,
	"shared_post_id" text,
	"link_url" text,
	"link_title" text,
	"link_description" text,
	"link_image_url" text,
	"poll_options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"poll_closed_at" timestamp with time zone,
	"place_label" text,
	"maps_pin_id" text,
	"place_lat" double precision,
	"place_lng" double precision,
	"staff_hidden" boolean DEFAULT false NOT NULL,
	"pending_review" boolean DEFAULT false NOT NULL,
	"is_announcement" boolean DEFAULT false NOT NULL,
	"edited_at" timestamp with time zone,
	"extensions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_posts_author_idx" ON "sf_social_posts" USING btree ("author_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_posts_audience_idx" ON "sf_social_posts" USING btree ("audience");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_posts_group_idx" ON "sf_social_posts" USING btree ("group_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_posts_page_idx" ON "sf_social_posts" USING btree ("page_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_posts_shared_post_idx" ON "sf_social_posts" USING btree ("shared_post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_posts_created_idx" ON "sf_social_posts" USING btree ("created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_posts_announcement_idx" ON "sf_social_posts" USING btree ("group_id","is_announcement");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_post_media" (
	"id" text PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"media_id" text NOT NULL,
	"mime_type" text,
	"role" text DEFAULT 'attachment' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_post_media_post_media_uidx" ON "sf_social_post_media" USING btree ("post_id","media_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_post_media_post_idx" ON "sf_social_post_media" USING btree ("post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_post_media_media_idx" ON "sf_social_post_media" USING btree ("media_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_reactions" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_user_id" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"kind" text DEFAULT 'like' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_reactions_actor_target_uidx" ON "sf_social_reactions" USING btree ("actor_user_id","target_type","target_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_reactions_target_idx" ON "sf_social_reactions" USING btree ("target_type","target_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_reactions_actor_idx" ON "sf_social_reactions" USING btree ("actor_user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"author_user_id" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"parent_comment_id" text,
	"staff_hidden" boolean DEFAULT false NOT NULL,
	"edited_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_comments_post_idx" ON "sf_social_comments" USING btree ("post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_comments_parent_idx" ON "sf_social_comments" USING btree ("parent_comment_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_comments_author_idx" ON "sf_social_comments" USING btree ("author_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_comments_created_idx" ON "sf_social_comments" USING btree ("created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_members" (
	"user_id" text PRIMARY KEY NOT NULL,
	"banned_at" timestamp with time zone,
	"hidden_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_members_banned_idx" ON "sf_social_members" USING btree ("banned_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_members_hidden_idx" ON "sf_social_members" USING btree ("hidden_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"post_id" text,
	"story_id" text,
	"comment_id" text,
	"reporter_user_id" text NOT NULL,
	"reason" text DEFAULT 'other' NOT NULL,
	"note" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sf_social_reports_target_chk" CHECK ("post_id" IS NOT NULL OR "story_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_reports_open_reporter_post_uidx"
  ON "sf_social_reports" ("reporter_user_id", "post_id")
  WHERE "status" = 'open';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_reports_open_reporter_story_uidx"
  ON "sf_social_reports" ("reporter_user_id", "story_id")
  WHERE "status" = 'open' AND "story_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_reports_post_idx" ON "sf_social_reports" USING btree ("post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_reports_story_idx" ON "sf_social_reports" USING btree ("story_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_reports_comment_idx" ON "sf_social_reports" USING btree ("comment_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_reports_reporter_idx" ON "sf_social_reports" USING btree ("reporter_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_reports_status_idx" ON "sf_social_reports" USING btree ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_reports_created_idx" ON "sf_social_reports" USING btree ("created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_activities" (
	"id" text PRIMARY KEY NOT NULL,
	"source_module" text NOT NULL,
	"source_id" text NOT NULL,
	"activity_kind" text NOT NULL,
	"actor_user_id" text NOT NULL,
	"post_id" text NOT NULL,
	"snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_activities_source_uidx" ON "sf_social_activities" USING btree ("source_module","source_id","activity_kind");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_activities_actor_idx" ON "sf_social_activities" USING btree ("actor_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_activities_post_idx" ON "sf_social_activities" USING btree ("post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_activities_created_idx" ON "sf_social_activities" USING btree ("created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_challenges" (
	"id" text PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"creator_user_id" text NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"length_days" integer NOT NULL,
	"accept_window_hours" integer NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"locked_at" timestamp with time zone,
	"outcome" text,
	"winner_entry_id" text,
	"extensions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_challenges_post_uidx" ON "sf_social_challenges" USING btree ("post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_challenges_creator_idx" ON "sf_social_challenges" USING btree ("creator_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_challenges_ends_idx" ON "sf_social_challenges" USING btree ("ends_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_challenges_locked_idx" ON "sf_social_challenges" USING btree ("locked_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_challenge_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"challenge_id" text NOT NULL,
	"user_id" text NOT NULL,
	"status" text DEFAULT 'invited' NOT NULL,
	"is_creator" boolean DEFAULT false NOT NULL,
	"invited_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"accept_deadline_at" timestamp with time zone,
	"upload_deadline_at" timestamp with time zone,
	"media_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_challenge_entries_challenge_user_uidx" ON "sf_social_challenge_entries" USING btree ("challenge_id","user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_challenge_entries_challenge_idx" ON "sf_social_challenge_entries" USING btree ("challenge_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_challenge_entries_user_idx" ON "sf_social_challenge_entries" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_challenge_entries_status_idx" ON "sf_social_challenge_entries" USING btree ("status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_challenge_likes" (
	"id" text PRIMARY KEY NOT NULL,
	"challenge_id" text NOT NULL,
	"actor_user_id" text NOT NULL,
	"entry_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_challenge_likes_actor_challenge_uidx" ON "sf_social_challenge_likes" USING btree ("actor_user_id","challenge_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_challenge_likes_challenge_idx" ON "sf_social_challenge_likes" USING btree ("challenge_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_challenge_likes_entry_idx" ON "sf_social_challenge_likes" USING btree ("entry_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_group_categories" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"kind" text DEFAULT 'general' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_group_categories_slug_uidx" ON "sf_social_group_categories" USING btree ("slug");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_group_categories_kind_idx" ON "sf_social_group_categories" USING btree ("kind");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"cover_media_id" text,
	"category_id" text NOT NULL,
	"visibility" text DEFAULT 'open' NOT NULL,
	"owner_user_id" text NOT NULL,
	"form_definition_id" text,
	"verified_at" timestamp with time zone,
	"extensions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_groups_slug_uidx" ON "sf_social_groups" USING btree ("slug");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_groups_category_idx" ON "sf_social_groups" USING btree ("category_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_groups_owner_idx" ON "sf_social_groups" USING btree ("owner_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_groups_visibility_idx" ON "sf_social_groups" USING btree ("visibility");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_group_members" (
	"id" text PRIMARY KEY NOT NULL,
	"group_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"invited_by_user_id" text,
	"rank_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_group_members_group_user_uidx" ON "sf_social_group_members" USING btree ("group_id","user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_group_members_user_idx" ON "sf_social_group_members" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_group_members_status_idx" ON "sf_social_group_members" USING btree ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_group_members_role_idx" ON "sf_social_group_members" USING btree ("role");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_group_members_rank_idx" ON "sf_social_group_members" USING btree ("rank_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_group_ranks" (
	"id" text PRIMARY KEY NOT NULL,
	"group_id" text NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"can_announce" boolean DEFAULT false NOT NULL,
	"can_manage_documents" boolean DEFAULT false NOT NULL,
	"can_manage_calendar" boolean DEFAULT false NOT NULL,
	"can_manage_members" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_group_ranks_group_idx" ON "sf_social_group_ranks" USING btree ("group_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_group_ranks_sort_idx" ON "sf_social_group_ranks" USING btree ("group_id","sort_order");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_group_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"group_id" text NOT NULL,
	"media_id" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"added_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_group_documents_group_idx" ON "sf_social_group_documents" USING btree ("group_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_group_documents_media_idx" ON "sf_social_group_documents" USING btree ("media_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_group_documents_added_by_idx" ON "sf_social_group_documents" USING btree ("added_by_user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_pages" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"cover_media_id" text,
	"avatar_media_id" text,
	"owner_user_id" text NOT NULL,
	"site_page_id" text,
	"status" text DEFAULT 'active' NOT NULL,
	"category_id" text,
	"discovery_exempt" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"handle_changed_at" timestamp with time zone,
	"verified_at" timestamp with time zone,
	"extensions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_pages_slug_uidx" ON "sf_social_pages" USING btree ("slug");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_pages_owner_idx" ON "sf_social_pages" USING btree ("owner_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_pages_site_page_idx" ON "sf_social_pages" USING btree ("site_page_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_pages_status_idx" ON "sf_social_pages" USING btree ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_pages_category_idx" ON "sf_social_pages" USING btree ("category_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_pages_avatar_media_idx" ON "sf_social_pages" USING btree ("avatar_media_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_page_admins" (
	"id" text PRIMARY KEY NOT NULL,
	"page_id" text NOT NULL,
	"user_id" text NOT NULL,
	"added_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_page_admins_page_user_uidx" ON "sf_social_page_admins" USING btree ("page_id","user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_page_admins_user_idx" ON "sf_social_page_admins" USING btree ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_page_likes" (
	"id" text PRIMARY KEY NOT NULL,
	"page_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_page_likes_user_page_uidx" ON "sf_social_page_likes" USING btree ("user_id","page_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_page_likes_page_idx" ON "sf_social_page_likes" USING btree ("page_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_stories" (
	"id" text PRIMARY KEY NOT NULL,
	"author_user_id" text NOT NULL,
	"media_id" text NOT NULL,
	"mime_type" text,
	"layers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"effect" text,
	"ai_labeled" boolean DEFAULT false NOT NULL,
	"stickers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"expired_at" timestamp with time zone,
	"extensions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_stories_author_idx" ON "sf_social_stories" USING btree ("author_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_stories_expires_idx" ON "sf_social_stories" USING btree ("expires_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_stories_expired_idx" ON "sf_social_stories" USING btree ("expired_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_stories_media_idx" ON "sf_social_stories" USING btree ("media_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_story_views" (
	"id" text PRIMARY KEY NOT NULL,
	"story_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_story_views_user_story_uidx" ON "sf_social_story_views" USING btree ("user_id","story_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_story_views_story_idx" ON "sf_social_story_views" USING btree ("story_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_story_views_user_idx" ON "sf_social_story_views" USING btree ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_albums" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"owner_type" text NOT NULL,
	"owner_id" text NOT NULL,
	"cover_media_id" text,
	"created_by_user_id" text NOT NULL,
	"extensions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_albums_owner_idx" ON "sf_social_albums" USING btree ("owner_type","owner_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_albums_created_by_idx" ON "sf_social_albums" USING btree ("created_by_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_albums_cover_media_idx" ON "sf_social_albums" USING btree ("cover_media_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_album_items" (
	"id" text PRIMARY KEY NOT NULL,
	"album_id" text NOT NULL,
	"media_id" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"added_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_album_items_album_media_uidx" ON "sf_social_album_items" USING btree ("album_id","media_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_album_items_album_idx" ON "sf_social_album_items" USING btree ("album_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_album_items_media_idx" ON "sf_social_album_items" USING btree ("media_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_album_items_added_by_idx" ON "sf_social_album_items" USING btree ("added_by_user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_follows" (
	"id" text PRIMARY KEY NOT NULL,
	"follower_user_id" text NOT NULL,
	"followee_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_follows_pair_uidx" ON "sf_social_follows" USING btree ("follower_user_id","followee_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_follows_follower_idx" ON "sf_social_follows" USING btree ("follower_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_follows_followee_idx" ON "sf_social_follows" USING btree ("followee_user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_saves" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"post_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_saves_user_post_uidx" ON "sf_social_saves" USING btree ("user_id","post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_saves_user_idx" ON "sf_social_saves" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_saves_post_idx" ON "sf_social_saves" USING btree ("post_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_post_tags" (
	"id" text PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"tag" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_post_tags_post_tag_uidx" ON "sf_social_post_tags" USING btree ("post_id","tag");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_post_tags_tag_idx" ON "sf_social_post_tags" USING btree ("tag");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_post_tags_post_idx" ON "sf_social_post_tags" USING btree ("post_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_mentions" (
	"id" text PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"mentioned_user_id" text NOT NULL,
	"handle" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_mentions_post_user_uidx" ON "sf_social_mentions" USING btree ("post_id","mentioned_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_mentions_mentioned_idx" ON "sf_social_mentions" USING btree ("mentioned_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_mentions_post_idx" ON "sf_social_mentions" USING btree ("post_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_social_poll_votes" (
	"id" text PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"user_id" text NOT NULL,
	"option_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_poll_votes_post_user_uidx" ON "sf_social_poll_votes" USING btree ("post_id","user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_poll_votes_post_idx" ON "sf_social_poll_votes" USING btree ("post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_poll_votes_user_idx" ON "sf_social_poll_votes" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_poll_votes_option_idx" ON "sf_social_poll_votes" USING btree ("option_id");
