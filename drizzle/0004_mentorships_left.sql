ALTER TABLE "tributes" ADD COLUMN "mentorships_left" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Existing victors start with a full allowance.
UPDATE "tributes" SET "mentorships_left" = 2 WHERE "status" = 'victor';
