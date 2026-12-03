"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { finishMentorship, startMentorship } from "@/db/queries/mentor";
import { clearPendingAward, createTribute, discardActiveRun, startVictorRun } from "@/db/queries/tributes";
import { DISTRICT_COSTS } from "@/game/rules/progression";
import { auth } from "@/lib/auth";

type Result = { ok: true } | { ok: false; error: string };

async function sessionUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? { id: session.user.id, name: session.user.name } : null;
}

const SIGNED_OUT = { ok: false as const, error: "Please sign in again." };

/** A free roll from Districts 10–12 (no district), or a district bought with experience. */
export async function newTribute(district?: number): Promise<Result> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  if (district !== undefined && DISTRICT_COSTS[district] === undefined) return { ok: false, error: "Unknown district." };
  return createTribute(user.id, user.name, district);
}

export async function sendVictorBack(tributeId: string): Promise<Result> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  return startVictorRun(user.id, String(tributeId));
}

export async function mentorWith(tributeId: string): Promise<Result> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  return startMentorship(user.id, String(tributeId));
}

const mentorResultSchema = z
  .object({ won: z.boolean(), placement: z.number().int().min(1).max(24) })
  .refine((r) => r.won === (r.placement === 1), "Only the last tribute standing wins.");

export async function endMentorship(raw: unknown): Promise<{ ok: true; experience: number; fame: number } | { ok: false; error: string }> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  const parsed = mentorResultSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "That result doesn't add up." };
  return finishMentorship(user.id, parsed.data);
}

/** The Village cutscene and award count-up have been shown. */
export async function acknowledgeAward(): Promise<Result> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  await clearPendingAward(user.id);
  return { ok: true };
}

/** Discards an unfinished tribute who hasn't been reaped yet (refunding a bought district). */
export async function discardTribute(): Promise<Result> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  return discardActiveRun(user.id);
}
