CREATE TABLE IF NOT EXISTS "sf_chat_conversations" (
  "id" text PRIMARY KEY NOT NULL,
  "kind" text NOT NULL,
  "user_low" text,
  "user_high" text,
  "title" text DEFAULT '' NOT NULL,
  "admin_user_id" text DEFAULT '' NOT NULL,
  "last_seq" integer DEFAULT 0 NOT NULL,
  "last_preview" text DEFAULT '' NOT NULL,
  "last_message_at" timestamp with time zone,
  "closed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_chat_dm_pair_uidx" ON "sf_chat_conversations" ("user_low", "user_high");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_chat_members" (
  "id" text PRIMARY KEY NOT NULL,
  "conversation_id" text NOT NULL,
  "user_id" text NOT NULL,
  "joined_at" timestamp with time zone DEFAULT now() NOT NULL,
  "left_at" timestamp with time zone,
  "first_visible_seq" integer DEFAULT 1 NOT NULL,
  "last_read_seq" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_chat_members_pair_uidx" ON "sf_chat_members" ("conversation_id", "user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sf_chat_members_user_idx" ON "sf_chat_members" ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_chat_messages" (
  "id" text PRIMARY KEY NOT NULL,
  "conversation_id" text NOT NULL,
  "seq" integer NOT NULL,
  "sender_id" text DEFAULT '' NOT NULL,
  "body" text DEFAULT '' NOT NULL,
  "client_key" text NOT NULL,
  "deleted_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_chat_messages_seq_uidx" ON "sf_chat_messages" ("conversation_id", "seq");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sf_chat_messages_client_uidx" ON "sf_chat_messages" ("conversation_id", "sender_id", "client_key");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_chat_prefs" (
  "user_id" text PRIMARY KEY NOT NULL,
  "dm_policy" text DEFAULT 'everyone' NOT NULL,
  "chat_disabled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_chat_reports" (
  "id" text PRIMARY KEY NOT NULL,
  "reporter_id" text NOT NULL,
  "message_id" text NOT NULL,
  "reason" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'open' NOT NULL,
  "snapshot" text DEFAULT '[]' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sf_chat_attachments" (
  "id" text PRIMARY KEY NOT NULL,
  "message_id" text NOT NULL,
  "media_id" text NOT NULL,
  "mime" text DEFAULT '' NOT NULL,
  "byte_size" integer DEFAULT 0 NOT NULL,
  "name" text DEFAULT '' NOT NULL
);
