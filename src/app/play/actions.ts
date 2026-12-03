"use server";

import { headers } from "next/headers";
import { aiFor } from "@/ai/usage";
import { backstoryTraitsSchema } from "@/ai/schemas";
import { clampTraits } from "@/content/traits";
import { z } from "zod";
import {
  runPrivateSession,
  trainingScoreFor,
  type SessionResult,
  changeTrainingSocial,
  answerInterview,
  finishGamesForUser,
  interviewComplete,
  saveBackstory,
  trainForUser,
  type GamesRewards,
  type InterviewState,
  type TrainingState,
} from "@/db/queries/run";
import { advanceTributePhase, getActiveTribute, saveTributeCreation } from "@/db/queries/tributes";
import { auth } from "@/lib/auth";
import { setFastGamesCookie } from "@/lib/fast-games-server";
import { ANSWER_MAX, BACKSTORY_MAX, cleanPlayerText } from "@/game/rules/content-check";
import { validateCreation } from "@/game/rules/creation";
import { BACKSTORY_PHASES, CONTINUE_ONLY_PHASES, isPhase, nextPhase } from "@/game/rules/phases";
import { acceptsProposal, allianceOfferers, MAX_ALLIES, scoutReport, type AllianceState, type ScoutReport } from "@/game/rules/alliances";
import { STATION_SKILL } from "@/game/rules/training";
import { describeFeedMoment, feedMomentSchema } from "@/game/rules/feed-moments";
import { validDemonstration } from "@/game/rules/private-session";
import type { TrainingStationId } from "@/game/sim/training-room";

export type ActionResult = { ok: true } | { ok: false; error: string };

async function sessionUser(): Promise<{ id: string } | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? { id: session.user.id } : null;
}

const SIGNED_OUT = { ok: false as const, error: "Please sign in again." };

/** Finishes a phase that has no form of its own (district, Reaping, training, interview). */
export async function continuePhase(from: string): Promise<ActionResult> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  if (!isPhase(from) || !CONTINUE_ONLY_PHASES.includes(from)) return { ok: false, error: "That step can't be skipped." };
  if (from === "interview") {
    const tribute = await getActiveTribute(user.id);
    if (!tribute || !(await interviewComplete(tribute))) return { ok: false, error: "Finish the interview first." };
  }
  if (from === "private_session") {
    const tribute = await getActiveTribute(user.id);
    if (!tribute || (await trainingScoreFor(tribute)) === null) return { ok: false, error: "The Gamemakers are still waiting for you." };
  }
  if (from === "backstory") {
    const tribute = await getActiveTribute(user.id);
    if (!tribute?.backstory.trim()) return { ok: false, error: "Save a backstory first." };
  }
  const to = nextPhase(from);
  if (!to || !(await advanceTributePhase(user.id, from, to))) return { ok: false, error: "Your tribute has already moved on." };
  return { ok: true };
}

export async function submitCreation(raw: unknown): Promise<ActionResult> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  const result = validateCreation(raw);
  if (!result.ok) return result;
  if (!(await saveTributeCreation(user.id, result.value))) return { ok: false, error: "Your tribute has already moved on." };
  return { ok: true };
}

export async function submitBackstory(
  raw: string,
): Promise<{ ok: true; traits: string[] } | { ok: false; error: string }> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  const tribute = await getActiveTribute(user.id);
  if (!tribute || !(BACKSTORY_PHASES as readonly string[]).includes(tribute.currentPhase)) {
    return { ok: false, error: "Create your tribute before writing a backstory." };
  }
  const cleaned = cleanPlayerText(String(raw), BACKSTORY_MAX);
  if (!cleaned.ok) return cleaned;
  const ai = await aiFor(user.id);
  const parsed = backstoryTraitsSchema.safeParse(await ai.pickBackstoryTraits({ backstory: cleaned.text, tributeName: tribute.name }));
  const result = parsed.success ? parsed.data : { traitIds: [], claimsCanonCharacter: false };
  if (result.claimsCanonCharacter) {
    return { ok: false, error: "Your tribute can't be, or be related to, a character from the books. Keep them original." };
  }
  const traits = clampTraits(result.traitIds);
  await saveBackstory(tribute.id, cleaned.text, traits);
  return { ok: true, traits };
}

export async function trainAtStation(
  station: string,
): Promise<{ ok: true; state: TrainingState; level: number } | { ok: false; error: string }> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  const skill = STATION_SKILL[station as TrainingStationId];
  if (!skill) return { ok: false, error: "Unknown station." };
  return trainForUser(user.id, skill);
}

export async function submitInterviewAnswer(
  raw: string,
): Promise<{ ok: true; state: InterviewState } | { ok: false; error: string }> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  const cleaned = cleanPlayerText(String(raw), ANSWER_MAX);
  if (!cleaned.ok) return cleaned;
  return answerInterview(user.id, cleaned.text, await aiFor(user.id));
}

const gamesResultSchema = z
  .object({
    won: z.boolean(),
    placement: z.number().int().min(1).max(24),
    kills: z.number().int().min(0).max(23),
    causeOfDeath: z.string().max(120).nullable(),
    daysSurvived: z.number().int().min(1).max(10),
  })
  .refine((r) => r.won === (r.placement === 1), "Only the last tribute standing wins.");

export async function finishGames(raw: unknown): Promise<{ ok: true; rewards: GamesRewards } | { ok: false; error: string }> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  const parsed = gamesResultSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "That result doesn't add up." };
  return finishGamesForUser(user.id, parsed.data);
}

/**
 * Capitol Feed posts for a big arena moment. Called in the background by the arena UI; the sim
 * never waits on it. The highlight text is built here from structured fields, not taken from the client.
 */
export async function capitolFeedHighlight(raw: unknown): Promise<{ ok: true; comments: { name: string; text: string }[] } | { ok: false; error: string }> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  const parsed = feedMomentSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Unknown moment." };
  const tribute = await getActiveTribute(user.id);
  if (!tribute || tribute.currentPhase !== "games") return { ok: false, error: "No Games in progress." };
  const description = describeFeedMoment(parsed.data, tribute);
  const ai = await aiFor(user.id);
  const { fanComments } = await ai.feedHighlight({ tributeName: tribute.name, highlight: { kind: parsed.data.kind, description } });
  return { ok: true, comments: fanComments.slice(0, 3) };
}

type SocialResult<T> = { ok: true; result: T; scouted: string[]; alliances: AllianceState } | { ok: false; error: string };

/** Watching a tribute train reveals their two best skills. */
export async function watchTribute(id: string): Promise<SocialResult<ScoutReport>> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  return changeTrainingSocial(user.id, ({ roster, scouted }) => {
    const target = roster.find((t) => t.id === id);
    if (!target) return { ok: false, error: "There's no tribute by that name here." };
    return { ok: true, scouted: scouted.includes(id) ? scouted : [...scouted, id], result: scoutReport(target) };
  });
}

/** Accepts or declines an alliance a tribute offered. Only the tributes who offered can be answered. */
export async function answerAllianceOffer(id: string, accept: boolean): Promise<SocialResult<{ allied: boolean }>> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  return changeTrainingSocial(user.id, ({ roster, gamesSeed, tribute, alliances }) => {
    if (!allianceOfferers(roster, gamesSeed, tribute.district).includes(id)) return { ok: false, error: "That tribute didn't offer an alliance." };
    if (alliances.allies.includes(id) || alliances.declined.includes(id)) return { ok: false, error: "You've already answered them." };
    if (accept && alliances.allies.length >= MAX_ALLIES) return { ok: false, error: `You can have at most ${MAX_ALLIES} allies.` };
    const next = accept ? { ...alliances, allies: [...alliances.allies, id] } : { ...alliances, declined: [...alliances.declined, id] };
    return { ok: true, alliances: next, result: { allied: accept } };
  });
}

/** Asks a tribute to ally. Their answer is fixed for the Games, so asking again can't change it. */
export async function proposeAlliance(id: string): Promise<SocialResult<{ allied: boolean; name: string }>> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  return changeTrainingSocial(user.id, ({ roster, gamesSeed, tribute, alliances }) => {
    const target = roster.find((t) => t.id === id);
    if (!target) return { ok: false, error: "There's no tribute by that name here." };
    if (alliances.allies.includes(id)) return { ok: false, error: `${target.name} is already your ally.` };
    if (alliances.proposed.includes(id) || alliances.declined.includes(id)) return { ok: false, error: `${target.name} has already given you an answer.` };
    if (alliances.allies.length >= MAX_ALLIES) return { ok: false, error: `You can have at most ${MAX_ALLIES} allies.` };
    const allied = acceptsProposal(target, { district: tribute.district, skills: tribute.skills }, gamesSeed);
    const next = { ...alliances, proposed: [...alliances.proposed, id], allies: allied ? [...alliances.allies, id] : alliances.allies };
    return { ok: true, alliances: next, result: { allied, name: target.name } };
  });
}

export async function demonstrateForGamemakers(skills: unknown, boldMove: unknown): Promise<{ ok: true; result: SessionResult } | { ok: false; error: string }> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  if (!validDemonstration(skills)) return { ok: false, error: "Pick one or two skills to show." };
  return runPrivateSession(user.id, skills, boldMove === true);
}

/** Dev-only: turns fast Games on or off for this browser. Rejected unless NODE_ENV is development. */
export async function setDevFastGames(on: boolean): Promise<ActionResult> {
  const user = await sessionUser();
  if (!user) return SIGNED_OUT;
  if (!(await setFastGamesCookie(on === true))) return { ok: false, error: "Fast Games are only available on a development server." };
  return { ok: true };
}
