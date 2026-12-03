-- Recreate the enum instead of ADD VALUE: a value added to an existing enum can't be used in the same transaction.
ALTER TYPE "public"."tribute_phase" RENAME TO "tribute_phase_old";--> statement-breakpoint
CREATE TYPE "public"."tribute_phase" AS ENUM('district', 'reaping', 'creation', 'backstory', 'training', 'private_session', 'interview', 'games', 'complete');--> statement-breakpoint
ALTER TABLE "tributes" ALTER COLUMN "current_phase" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "tributes" ALTER COLUMN "current_phase" SET DATA TYPE "public"."tribute_phase" USING "current_phase"::text::"public"."tribute_phase";--> statement-breakpoint
ALTER TABLE "tributes" ALTER COLUMN "current_phase" SET DEFAULT 'district';--> statement-breakpoint
DROP TYPE "public"."tribute_phase_old";--> statement-breakpoint
ALTER TABLE "tributes" ADD COLUMN "creation_seed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "tributes_one_in_progress_per_user" ON "tributes" USING btree ("user_id") WHERE "tributes"."status" = 'in_progress';
