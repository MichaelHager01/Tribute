ALTER TABLE "profiles" ADD COLUMN "pending_award" jsonb;--> statement-breakpoint
ALTER TABLE "tributes" ADD COLUMN "fame" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tributes" ADD COLUMN "games_played" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tributes" ADD COLUMN "wins" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tributes" ADD COLUMN "total_kills" integer DEFAULT 0 NOT NULL;