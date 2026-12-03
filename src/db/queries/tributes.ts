import "server-only";
import { randomInt } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { Appearance, Gender } from "@/content/appearance";
import { db } from "@/db";
import { games, gamesResults, profiles, tributes } from "@/db/schema";
import { canAdvance, type Phase } from "@/game/rules/phases";
import { rollNewTribute } from "@/game/rules/new-tribute";

export type ActiveTribute = typeof tributes.$inferSelect & {
  games: { id: string; gamesNumber: number; arenaId: string; seed: number } | null;
};

const newSeed = () => randomInt(1, 0x7fffffff);

export async function getActiveTribute(userId: string): Promise<ActiveTribute | null> {
  const rows = await db
    .select({ tribute: tributes, games: { id: games.id, gamesNumber: games.gamesNumber, arenaId: games.arenaId, seed: games.seed } })
    .from(tributes)
    .leftJoin(games, eq(games.id, tributes.currentGamesId))
    .where(and(eq(tributes.userId, userId), eq(tributes.status, "in_progress")))
    .limit(1);
  const row = rows[0];
  return row ? { ...row.tribute, games: row.games } : null;
}

/** Returns the player's in-progress tribute, creating one at the district phase if needed. */
export async function getOrCreateActiveTribute(userId: string, displayName: string): Promise<ActiveTribute> {
  const existing = await getActiveTribute(userId);
  if (existing) return existing;

  await db.transaction(async (tx) => {
    await tx.insert(profiles).values({ userId, displayName }).onConflictDoNothing();
    const [profile] = await tx.select().from(profiles).where(eq(profiles.userId, userId));
    const creationSeed = newSeed();
    const [last] = await tx
      .select({ arenaId: games.arenaId })
      .from(gamesResults)
      .innerJoin(games, eq(games.id, gamesResults.gamesId))
      .innerJoin(tributes, eq(tributes.id, gamesResults.tributeId))
      .where(eq(tributes.userId, userId))
      .orderBy(desc(games.createdAt))
      .limit(1);
    const { district, skills, arena } = rollNewTribute(creationSeed, profile.unlockedDistricts, { lastArenaId: last?.arenaId });
    const [game] = await tx
      .insert(games)
      .values({ gamesNumber: arena.gamesNumber, arenaId: arena.id, seed: newSeed(), status: "pending" })
      .returning({ id: games.id });
    const inserted = await tx
      .insert(tributes)
      .values({
        userId,
        name: "",
        district,
        age: 16,
        gender: "female",
        skills,
        creationSeed,
        currentPhase: "district",
        currentGamesId: game.id,
      })
      .onConflictDoNothing()
      .returning({ id: tributes.id });
    // Another request created the tribute first; drop the unused Games row.
    if (inserted.length === 0) await tx.delete(games).where(eq(games.id, game.id));
  });

  const created = await getActiveTribute(userId);
  if (!created) throw new Error("Failed to create tribute");
  return created;
}

/** Moves the tribute forward exactly one phase. Returns false if it was not in `from`. */
export async function advanceTributePhase(userId: string, from: Phase, to: Phase): Promise<boolean> {
  if (!canAdvance(from, to)) return false;
  const updated = await db
    .update(tributes)
    .set({ currentPhase: to })
    .where(and(eq(tributes.userId, userId), eq(tributes.status, "in_progress"), eq(tributes.currentPhase, from)))
    .returning({ id: tributes.id });
  return updated.length === 1;
}

/** Saves the creator choices and moves on to the backstory. Inputs must already be validated. */
export async function saveTributeCreation(
  userId: string,
  input: { name: string; age: number; gender: Gender; appearance: Appearance },
): Promise<boolean> {
  const updated = await db
    .update(tributes)
    .set({ ...input, currentPhase: "backstory" })
    .where(and(eq(tributes.userId, userId), eq(tributes.status, "in_progress"), eq(tributes.currentPhase, "creation")))
    .returning({ id: tributes.id });
  return updated.length === 1;
}
