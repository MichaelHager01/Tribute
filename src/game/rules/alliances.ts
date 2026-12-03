import { getDistrict } from "@/content/districts";
import { skillName } from "@/content/skills";
import { seedFromString, Rng } from "@/game/sim/rng";
import type { Personality, RosterTribute } from "./roster";
import { bestSkills } from "./training";

export const MAX_ALLIES = 2;

export type AllianceState = { allies: string[]; declined: string[]; proposed: string[] };
export const EMPTY_ALLIANCES: AllianceState = { allies: [], declined: [], proposed: [] };

/** Up to two tributes who will offer the player an alliance in the Training Center. */
export function allianceOfferers(roster: readonly RosterTribute[], gamesSeed: number, playerDistrict: number): string[] {
  const rng = new Rng(gamesSeed ^ 0xa11e);
  const candidates = roster.filter((t) => t.personality === "survivalist" || t.personality === "opportunist");
  // Tributes from the player's own and neighbouring districts are likelier to reach out.
  const weighted = candidates.flatMap((t) => (Math.abs(t.district - playerDistrict) <= 1 ? [t, t, t] : [t]));
  const picked: string[] = [];
  for (let i = 0; i < 20 && picked.length < 2 && weighted.length > 0; i++) {
    const t = rng.pick(weighted);
    if (!picked.includes(t.id)) picked.push(t.id);
  }
  return picked;
}

const BASE_ACCEPT: Record<Personality, number> = { career: 0.05, loner: 0.15, survivalist: 0.55, opportunist: 0.4 };

/**
 * Whether a tribute accepts the player's proposal. Deterministic per Games and tribute, so
 * asking again can't change the answer. Careers only take strong tributes from Career districts.
 */
export function acceptsProposal(
  tribute: RosterTribute,
  player: { district: number; skills: Record<string, number> },
  gamesSeed: number,
): boolean {
  const best = bestSkills(player.skills, 1)[0]?.level ?? 0;
  let chance = BASE_ACCEPT[tribute.personality];
  if (tribute.personality === "career") chance = getDistrict(player.district).career && best >= 3 ? 0.7 : 0.03;
  else {
    chance += best * 0.05;
    if (tribute.district === player.district) chance += 0.2;
  }
  return new Rng(gamesSeed ^ seedFromString(tribute.id)).next() < Math.min(0.9, chance);
}

export type ScoutReport = { id: string; name: string; district: number; career: boolean; best: { skill: string; name: string; level: number }[] };

/** What watching a tribute train reveals: their two best skills after training. */
export function scoutReport(t: RosterTribute): ScoutReport {
  return {
    id: t.id,
    name: t.name,
    district: t.district,
    career: t.personality === "career",
    best: bestSkills(t.trainedSkills, 2).map((b) => ({ ...b, name: skillName(b.skill) })),
  };
}
