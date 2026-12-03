ALTER TABLE "tributes" ADD COLUMN "purchase_cost" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Victors from before migration 0003 have no stats; rebuild them from their saved results.
UPDATE "tributes" t SET
  "games_played" = s.games,
  "wins" = s.wins,
  "total_kills" = s.kills
FROM (
  SELECT r."tribute_id", count(*)::int AS games, count(*) FILTER (WHERE r."placement" = 1)::int AS wins, coalesce(sum(r."kills"), 0)::int AS kills
  FROM "games_results" r GROUP BY r."tribute_id"
) s
WHERE t."id" = s."tribute_id" AND t."status" = 'victor' AND t."games_played" = 0;--> statement-breakpoint
-- Their fame was kept on the account then; split it evenly across that account's victors who have none.
UPDATE "tributes" t SET "fame" = p."fame" / c.n
FROM "profiles" p, (SELECT "user_id", count(*)::int AS n FROM "tributes" WHERE "status" = 'victor' AND "fame" = 0 GROUP BY "user_id") c
WHERE t."user_id" = p."user_id" AND c."user_id" = t."user_id" AND t."status" = 'victor' AND t."fame" = 0 AND p."fame" > 0;
