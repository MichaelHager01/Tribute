import "server-only";
import { randomInt } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { drawArena } from "@/content/arenas";
import type { Appearance } from "@/content/appearance";
import { db } from "@/db";
import { games, mentorships, profiles, tributes } from "@/db/schema";
import { decayedMentorAwards, levelFor } from "@/game/rules/progression";
import { generateRoster, type RosterTribute } from "@/game/rules/roster";
import { Rng } from "@/game/sim/rng";
import { activeRunWhere } from "./tributes";

const newSeed = () => randomInt(1, 0x7fffffff);

/** All 24 tributes in a mentor Games are computer-controlled (no player slot is left out). */
export function mentorRoster(seed: number): RosterTribute[] {
  return generateRoster(seed, { district: 0, gender: "female" });
}

export function pickMentee(roster: RosterTribute[], district: number, seed: number): RosterTribute {
  const fromDistrict = roster.filter((t) => t.district === district);
  return new Rng(seed ^ 0x3e7).pick(fromDistrict);
}

export type ActiveMentorship = {
  id: string;
  victor: { id: string; name: string; district: number; appearance: Appearance; fame: number };
  games: { id: string; seed: number; gamesNumber: number };
  mentee: RosterTribute;
  roster: RosterTribute[];
};

export async function getActiveMentorship(userId: string): Promise<ActiveMentorship | null> {
  const [row] = await db
    .select({ m: mentorships, victor: tributes, game: games })
    .from(mentorships)
    .innerJoin(tributes, eq(tributes.id, mentorships.mentorTributeId))
    .innerJoin(games, eq(games.id, mentorships.gamesId))
    .where(and(eq(tributes.userId, userId), eq(mentorships.outcome, "pending")))
    .limit(1);
  if (!row) return null;
  const roster = mentorRoster(row.game.seed);
  const menteeId = (row.m.menteeNpcData as { id?: string } | null)?.id;
  const mentee = roster.find((t) => t.id === menteeId) ?? pickMentee(roster, row.victor.district, row.game.seed);
  return {
    id: row.m.id,
    victor: { id: row.victor.id, name: row.victor.name, district: row.victor.district, appearance: row.victor.appearance as Appearance, fame: row.victor.fame },
    games: { id: row.game.id, seed: row.game.seed, gamesNumber: row.game.gamesNumber },
    mentee,
    roster,
  };
}

/** A resting victor mentors their district's next (computer) tribute. Never risks the victor. */
export async function startMentorship(userId: string, victorId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const [victor] = await tx
      .select()
      .from(tributes)
      .where(and(eq(tributes.id, victorId), eq(tributes.userId, userId), eq(tributes.status, "victor"), eq(tributes.currentPhase, "complete")))
      .for("update");
    if (!victor) return { ok: false as const, error: "That victor can't mentor right now." };
    const [run] = await tx.select({ id: tributes.id }).from(tributes).where(activeRunWhere(userId)).limit(1);
    if (run) return { ok: false as const, error: "Finish your current tribute's run first." };
    const [pending] = await tx
      .select({ id: mentorships.id })
      .from(mentorships)
      .innerJoin(tributes, eq(tributes.id, mentorships.mentorTributeId))
      .where(and(eq(tributes.userId, userId), eq(mentorships.outcome, "pending")))
      .limit(1);
    if (pending) return { ok: false as const, error: "You're already mentoring." };
    const seed = newSeed();
    const arena = drawArena(new Rng(seed), { victor: false });
    const [game] = await tx
      .insert(games)
      .values({ gamesNumber: arena.gamesNumber, arenaId: arena.id, seed, status: "in_progress", startedAt: new Date() })
      .returning({ id: games.id });
    const mentee = pickMentee(mentorRoster(seed), victor.district, seed);
    // Each mentorship since the victor's last win pays half the previous one; record this one's step.
    await tx.update(tributes).set({ mentorshipsSinceWin: victor.mentorshipsSinceWin + 1 }).where(eq(tributes.id, victor.id));
    await tx.insert(mentorships).values({
      mentorTributeId: victor.id,
      gamesId: game.id,
      menteeNpcData: { id: mentee.id, name: mentee.name, gender: mentee.gender, step: victor.mentorshipsSinceWin },
      outcome: "pending",
    });
    return { ok: true as const };
  });
}

export async function finishMentorship(
  userId: string,
  result: { won: boolean; placement: number },
): Promise<{ ok: true; experience: number; fame: number } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ m: mentorships, victor: tributes, game: games })
      .from(mentorships)
      .innerJoin(tributes, eq(tributes.id, mentorships.mentorTributeId))
      .innerJoin(games, eq(games.id, mentorships.gamesId))
      .where(and(eq(tributes.userId, userId), eq(mentorships.outcome, "pending")))
      .for("update");
    if (!row) return { ok: false as const, error: "There's no mentoring in progress." };
    const step = (row.m.menteeNpcData as { step?: number } | null)?.step ?? 0;
    const awards = decayedMentorAwards({ ...result, mentorshipsSinceWin: step });
    await tx.update(mentorships).set({ outcome: result.won ? "won" : "lost" }).where(eq(mentorships.id, row.m.id));
    await tx.update(games).set({ status: "completed", endedAt: new Date() }).where(eq(games.id, row.game.id));
    await tx.update(tributes).set({ fame: row.victor.fame + awards.fame }).where(eq(tributes.id, row.victor.id));
    const [profile] = await tx.select().from(profiles).where(eq(profiles.userId, userId)).for("update");
    const total = profile.experience + awards.experience;
    const menteeName = (row.m.menteeNpcData as { name?: string } | null)?.name ?? "your mentee";
    await tx
      .update(profiles)
      .set({
        experience: total,
        level: levelFor(total),
        pendingAward: {
          kind: "mentor",
          tributeId: row.victor.id,
          tributeName: row.victor.name,
          district: row.victor.district,
          gamesNumber: row.game.gamesNumber,
          experience: awards.experience,
          fame: awards.fame,
          menteeName,
          menteePlacement: result.placement,
        },
      })
      .where(eq(profiles.userId, userId));
    return { ok: true as const, ...awards };
  });
}
