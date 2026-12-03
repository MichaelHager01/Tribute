import "server-only";
import { randomInt } from "node:crypto";
import { and, desc, eq, inArray, ne, sql, type SQL } from "drizzle-orm";
import { drawArena } from "@/content/arenas";
import type { Appearance, Gender } from "@/content/appearance";
import { db } from "@/db";
import { games, gamesResults, mentorships, profiles, tributes } from "@/db/schema";
import type { PendingAward } from "@/db/schema/game";
import { canAdvance, type Phase } from "@/game/rules/phases";
import { rollNewTribute } from "@/game/rules/new-tribute";
import { districtCost, isDiscardableRun } from "@/game/rules/progression";
import { Rng } from "@/game/sim/rng";

export type ActiveTribute = typeof tributes.$inferSelect & {
  games: { id: string; gamesNumber: number; arenaId: string; seed: number } | null;
};

const newSeed = () => randomInt(1, 0x7fffffff);

/**
 * A tribute in a run: a new tribute that hasn't finished, or a victor who re-entered the Games.
 * Resting victors (phase "complete") and the fallen are not active.
 */
export function activeRunWhere(userId: string): SQL {
  return and(eq(tributes.userId, userId), inArray(tributes.status, ["in_progress", "victor"]), ne(tributes.currentPhase, "complete"))!;
}

export async function getActiveTribute(userId: string): Promise<ActiveTribute | null> {
  const rows = await db
    .select({ tribute: tributes, games: { id: games.id, gamesNumber: games.gamesNumber, arenaId: games.arenaId, seed: games.seed } })
    .from(tributes)
    .leftJoin(games, eq(games.id, tributes.currentGamesId))
    .where(activeRunWhere(userId))
    .limit(1);
  const row = rows[0];
  return row ? { ...row.tribute, games: row.games } : null;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Deletes an unfinished new tribute (before the Reaping) and its unused Games, refunding any
 * experience spent on its district.
 */
async function discardRun(tx: Tx, userId: string, run: typeof tributes.$inferSelect) {
  await tx.delete(tributes).where(eq(tributes.id, run.id));
  if (run.currentGamesId) await tx.delete(games).where(and(eq(games.id, run.currentGamesId), eq(games.status, "pending")));
  if (run.purchaseCost > 0) {
    await tx.update(profiles).set({ experience: sql`${profiles.experience} + ${run.purchaseCost}` }).where(eq(profiles.userId, userId));
  }
}

/**
 * Clears the way for a new run or mentorship: an unfinished new tribute is discarded (and its
 * district refunded); a run past the Reaping or a mentorship in progress blocks, with the reason.
 */
export async function clearForNewActivity(tx: Tx, userId: string): Promise<string | null> {
  const [run] = await tx.select().from(tributes).where(activeRunWhere(userId)).limit(1).for("update");
  if (run && !isDiscardableRun(run.status, run.currentPhase)) return "Finish your current tribute's run first.";
  const blocker = await mentorshipBlocker(tx, userId);
  if (blocker) return blocker;
  if (run) await discardRun(tx, userId, run);
  return null;
}

async function mentorshipBlocker(tx: Tx, userId: string): Promise<string | null> {
  const [mentoring] = await tx
    .select({ id: mentorships.id })
    .from(mentorships)
    .innerJoin(tributes, eq(tributes.id, mentorships.mentorTributeId))
    .where(and(eq(tributes.userId, userId), eq(mentorships.outcome, "pending")))
    .limit(1);
  return mentoring ? "Finish mentoring first." : null;
}

/** The player's explicit "discard this tribute" from the main screen. */
export async function discardActiveRun(userId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const [run] = await tx.select().from(tributes).where(activeRunWhere(userId)).limit(1).for("update");
    if (!run) return { ok: false as const, error: "There's no tribute to discard." };
    if (!isDiscardableRun(run.status, run.currentPhase)) return { ok: false as const, error: "Only a tribute who hasn't been reaped yet can be discarded." };
    await discardRun(tx, userId, run);
    return { ok: true as const };
  });
}

/** The arena of the player's most recent Games, so the next draw can avoid repeating it. */
export async function lastArenaFor(tx: Tx | typeof db, userId: string): Promise<string | null> {
  const [last] = await tx
    .select({ arenaId: games.arenaId })
    .from(gamesResults)
    .innerJoin(games, eq(games.id, gamesResults.gamesId))
    .innerJoin(tributes, eq(tributes.id, gamesResults.tributeId))
    .where(eq(tributes.userId, userId))
    .orderBy(desc(games.createdAt))
    .limit(1);
  return last?.arenaId ?? null;
}

export async function ensureProfile(userId: string, displayName: string) {
  await db.insert(profiles).values({ userId, displayName }).onConflictDoNothing();
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  return profile;
}

/**
 * Creates a new tribute at the district phase: a free roll from Districts 10–12, or a district
 * bought with account experience (deducted here, server-side).
 */
export async function createTribute(userId: string, displayName: string, chosenDistrict?: number): Promise<{ ok: true } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    await tx.insert(profiles).values({ userId, displayName }).onConflictDoNothing();
    const busy = await clearForNewActivity(tx, userId);
    if (busy) return { ok: false as const, error: busy };
    // Read experience after any refund from a discarded tribute.
    const [profile] = await tx.select().from(profiles).where(eq(profiles.userId, userId)).for("update");
    const purchaseCost = chosenDistrict === undefined ? 0 : districtCost(chosenDistrict);
    if (chosenDistrict !== undefined) {
      const cost = districtCost(chosenDistrict);
      if (profile.experience < cost) return { ok: false as const, error: `District ${chosenDistrict} costs ${cost} experience. You have ${profile.experience}.` };
      await tx.update(profiles).set({ experience: profile.experience - cost }).where(eq(profiles.userId, userId));
    }
    const creationSeed = newSeed();
    const { district, skills, arena } = rollNewTribute(creationSeed, profile.unlockedDistricts, {
      chosenDistrict,
      lastArenaId: await lastArenaFor(tx, userId),
    });
    const [game] = await tx
      .insert(games)
      .values({ gamesNumber: arena.gamesNumber, arenaId: arena.id, seed: newSeed(), status: "pending" })
      .returning({ id: games.id });
    await tx.insert(tributes).values({
      userId,
      name: "",
      district,
      age: 16,
      gender: "female",
      skills,
      creationSeed,
      currentPhase: "district",
      currentGamesId: game.id,
      purchaseCost,
    });
    return { ok: true as const };
  });
}

/**
 * Sends a living victor back into the Games. They keep their district, skills, and fame, and
 * start at the Reaping (no new district, creator, or backstory).
 */
export async function startVictorRun(userId: string, tributeId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const [victor] = await tx
      .select()
      .from(tributes)
      .where(and(eq(tributes.id, tributeId), eq(tributes.userId, userId), eq(tributes.status, "victor"), eq(tributes.currentPhase, "complete")))
      .for("update");
    if (!victor) return { ok: false as const, error: "That victor can't be sent back right now." };
    const busy = await clearForNewActivity(tx, userId);
    if (busy) return { ok: false as const, error: busy };
    // Victors re-entering the Games can draw the victors-only 75th (owner decision 4).
    const arena = drawArena(new Rng(newSeed()), { lastArenaId: await lastArenaFor(tx, userId), victor: true });
    const [game] = await tx
      .insert(games)
      .values({ gamesNumber: arena.gamesNumber, arenaId: arena.id, seed: newSeed(), status: "pending" })
      .returning({ id: games.id });
    await tx.update(tributes).set({ currentPhase: "reaping", currentGamesId: game.id }).where(eq(tributes.id, victor.id));
    return { ok: true as const };
  });
}

/** Moves the tribute forward exactly one phase. Returns false if it was not in `from`. */
export async function advanceTributePhase(userId: string, from: Phase, to: Phase): Promise<boolean> {
  if (!canAdvance(from, to)) return false;
  const updated = await db
    .update(tributes)
    .set({ currentPhase: to })
    .where(and(activeRunWhere(userId), eq(tributes.currentPhase, from)))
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
    .where(and(activeRunWhere(userId), eq(tributes.status, "in_progress"), eq(tributes.currentPhase, "creation")))
    .returning({ id: tributes.id });
  return updated.length === 1;
}

// --- Main screen ----------------------------------------------------------------------------

export type RosterEntry = {
  id: string;
  name: string;
  district: number;
  appearance: Appearance | Record<string, never>;
  fame: number;
  gamesPlayed: number;
  wins: number;
  kills: number;
  mentorshipsSinceWin: number;
  status: "victor" | "fallen";
};

export type HomeData = {
  experience: number;
  pendingAward: PendingAward | null;
  activeRun: { name: string; district: number; phase: string; victor: boolean; discardable: boolean; refund: number } | null;
  mentoring: { victorName: string } | null;
  victors: RosterEntry[];
  fallen: RosterEntry[];
};

export async function getHome(userId: string, displayName: string): Promise<HomeData> {
  const profile = await ensureProfile(userId, displayName);
  const active = await getActiveTribute(userId);
  const rows = await db
    .select()
    .from(tributes)
    .where(and(eq(tributes.userId, userId), inArray(tributes.status, ["victor", "fallen"])))
    .orderBy(desc(tributes.updatedAt));
  const toEntry = (t: typeof tributes.$inferSelect): RosterEntry => ({
    id: t.id,
    name: t.name,
    district: t.district,
    appearance: t.appearance as Appearance,
    fame: t.fame,
    gamesPlayed: t.gamesPlayed,
    wins: t.wins,
    kills: t.totalKills,
    mentorshipsSinceWin: t.mentorshipsSinceWin,
    status: t.status as "victor" | "fallen",
  });
  const [mentoring] = await db
    .select({ victorName: tributes.name })
    .from(mentorships)
    .innerJoin(tributes, eq(tributes.id, mentorships.mentorTributeId))
    .where(and(eq(tributes.userId, userId), eq(mentorships.outcome, "pending")))
    .limit(1);
  return {
    experience: profile.experience,
    pendingAward: profile.pendingAward ?? null,
    activeRun: active
      ? {
          name: active.name,
          district: active.district,
          phase: active.currentPhase,
          victor: active.status === "victor",
          discardable: isDiscardableRun(active.status, active.currentPhase),
          refund: active.purchaseCost,
        }
      : null,
    mentoring: mentoring ?? null,
    victors: rows.filter((t) => t.status === "victor").map(toEntry),
    fallen: rows.filter((t) => t.status === "fallen" && t.name).slice(0, 12).map(toEntry),
  };
}

export async function clearPendingAward(userId: string) {
  await db.update(profiles).set({ pendingAward: null }).where(eq(profiles.userId, userId));
}
