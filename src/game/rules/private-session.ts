import { isCombatSkill, type SkillId, SKILL_IDS, skillName } from "@/content/skills";
import { getTrait } from "@/content/traits";
import { seedFromString, Rng } from "@/game/sim/rng";
import type { RosterTribute } from "./roster";
import { bestSkills } from "./training";

export const BOLD_MOVE_FAME = 5;

export type SessionInput = {
  skills: Record<string, number>;
  build: "slight" | "average" | "sturdy";
  traits?: readonly string[];
  /** One or two skills to demonstrate. */
  demonstrated: string[];
  boldMove: boolean;
  /** From a Career district: years of training show in the polish (plan: Careers usually score 8–10). */
  career?: boolean;
};

export function validDemonstration(demonstrated: unknown): demonstrated is SkillId[] {
  return (
    Array.isArray(demonstrated) &&
    demonstrated.length >= 1 &&
    demonstrated.length <= 2 &&
    new Set(demonstrated).size === demonstrated.length &&
    demonstrated.every((s) => (SKILL_IDS as readonly string[]).includes(s))
  );
}

/**
 * Training score from 1 to 12 (plan 4.6): skill levels shown, build, traits, a random factor,
 * and the bold move, which widens the swing both ways. Deterministic per seed; server-side.
 */
export function trainingScore(input: SessionInput, seed: number): number {
  const rng = new Rng(seed);
  const levels = input.demonstrated.map((s) => input.skills[s] ?? 0);
  let score = 1 + (levels.reduce((a, b) => a + b, 0) / levels.length) * 1.45 + (input.career ? 1 : 0);
  if (levels.length === 2 && Math.min(...levels) >= 2) score += 0.5;
  const shown = new Set(input.demonstrated);
  if (input.build === "sturdy" && input.demonstrated.some(isCombatSkill)) score += 0.5;
  if (input.build === "slight" && (shown.has("climbing") || shown.has("camouflage"))) score += 0.5;
  for (const id of input.traits ?? []) {
    const skill = getTrait(id)?.effect.skill;
    if (skill && shown.has(skill)) score += 0.5;
  }
  score += input.boldMove ? rng.range(-3, 3.5) : rng.range(-1, 1.5);
  return Math.max(1, Math.min(12, Math.round(score)));
}

export function sessionSeed(gamesSeed: number, tributeId: string): number {
  return (gamesSeed ^ seedFromString(`session:${tributeId}`)) >>> 0;
}

/** Computer tributes show their best one or two skills; a few try a bold move. */
export function npcSession(t: RosterTribute, gamesSeed: number): { score: number; demonstrated: string[]; boldMove: boolean } {
  const seed = sessionSeed(gamesSeed, t.id);
  const rng = new Rng(seed ^ 0x51);
  const best = bestSkills(t.trainedSkills, 2).map((b) => b.skill);
  const career = t.personality === "career";
  const demonstrated = best.length ? best.slice(0, rng.chance(career ? 0.3 : 0.7) ? 2 : 1) : ["hand_to_hand"];
  const boldMove = rng.chance(0.2);
  return { demonstrated, boldMove, score: trainingScore({ skills: t.trainedSkills, build: t.appearance.build, demonstrated, boldMove, career }, seed) };
}

const BOLD_LINES: Partial<Record<SkillId, string>> = {
  archery: "You put an arrow through the Gamemakers' punch bowl. Punch rains down the balcony.",
  knives: "You throw a knife that pins a Gamemaker's napkin to the banquet table.",
  spear: "Your spear flies up and sticks, quivering, in the balcony rail.",
  sword: "You cut a dummy in half and kick its head up onto the banquet table.",
  axe: "You split a dummy from crown to floor with one swing.",
  climbing: "You climb the nets to the balcony rail and salute the Head Gamemaker.",
  camouflage: "You paint the Gamemakers' banquet table onto your own arms, perfectly.",
  edible_plants: "You eat a berry they swear is nightlock, smile, and name the plant it really came from.",
  snares: "You rig a snare that yanks a Gamemaker's chair out from under him.",
  fire_starting: "You light a fire under the balcony. The smoke clears the banquet.",
  hand_to_hand: "You put the trainer on the mat in three seconds, then help him up.",
};

/** Narration for the session, in order, ending before the score is revealed. */
export function sessionNarration(input: SessionInput, score: number): string[] {
  const [first, second] = input.demonstrated;
  const lines = [
    "The Gamemakers are tired. It's the end of a long day, and the roast pig has been carved.",
    `You show them ${skillName(first)}${second ? `, then ${skillName(second)}` : ""}.`,
  ];
  if (input.boldMove) {
    lines.push(BOLD_LINES[first as SkillId] ?? "You turn your back on them and bow to the empty room.");
    lines.push(score >= 9 ? "Silence. Then the Head Gamemaker starts to clap." : score <= 4 ? "Nobody laughs. Someone calls for security." : "A few of them sit up. One raises a glass.");
  } else {
    lines.push(score >= 8 ? "Heads turn away from the banquet. They're watching now." : score <= 4 ? "Most of them don't look up from their plates." : "A couple of them take notes.");
  }
  lines.push("\"Thank you. You're dismissed.\"");
  return lines;
}
