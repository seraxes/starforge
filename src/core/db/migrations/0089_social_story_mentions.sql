-- Social story user tags (E3). Rows — not layers. Plain text ids; no FK.
CREATE TABLE IF NOT EXISTS "sf_social_story_mentions" (
	"id" text PRIMARY KEY NOT NULL,
	"story_id" text NOT NULL,
	"mentioned_user_id" text NOT NULL,
	"handle" text NOT NULL,
	"x" double precision NOT NULL,
	"y" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_social_story_mentions_story_user_uidx" ON "sf_social_story_mentions" USING btree ("story_id","mentioned_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_story_mentions_mentioned_idx" ON "sf_social_story_mentions" USING btree ("mentioned_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_social_story_mentions_story_idx" ON "sf_social_story_mentions" USING btree ("story_id");
