"use server";

import { headers } from "next/headers";
import { advanceTributePhase, saveTributeCreation } from "@/db/queries/tributes";
import { auth } from "@/lib/auth";
import { validateCreation } from "@/game/rules/creation";
import { CONTINUE_ONLY_PHASES, isPhase, nextPhase } from "@/game/rules/phases";

export type ActionResult = { ok: true } | { ok: false; error: string };

async function sessionUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user.id ?? null;
}

/** Finishes a phase that has no form (district declaration, Reaping). */
export async function continuePhase(from: string): Promise<ActionResult> {
  const userId = await sessionUserId();
  if (!userId) return { ok: false, error: "Please sign in again." };
  if (!isPhase(from) || !CONTINUE_ONLY_PHASES.includes(from)) return { ok: false, error: "That step can't be skipped." };
  const to = nextPhase(from);
  if (!to || !(await advanceTributePhase(userId, from, to))) return { ok: false, error: "Your tribute has already moved on." };
  return { ok: true };
}

export async function submitCreation(raw: unknown): Promise<ActionResult> {
  const userId = await sessionUserId();
  if (!userId) return { ok: false, error: "Please sign in again." };
  const result = validateCreation(raw);
  if (!result.ok) return result;
  if (!(await saveTributeCreation(userId, result.value))) return { ok: false, error: "Your tribute has already moved on." };
  return { ok: true };
}
