ALTER TABLE "sf_documents_links" ADD COLUMN IF NOT EXISTS "submission_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sf_documents_links" ADD COLUMN IF NOT EXISTS "address" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sf_documents_links" ADD COLUMN IF NOT EXISTS "ev_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sf_documents_links" ADD COLUMN IF NOT EXISTS "signer_user_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sf_documents_links" ADD COLUMN IF NOT EXISTS "signer_signature_media_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sf_documents_links" ADD COLUMN IF NOT EXISTS "countersigner_user_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sf_documents_links" ADD COLUMN IF NOT EXISTS "countersigner_signature_media_id" text DEFAULT '' NOT NULL;
