import { isCombatSkill, MAX_SKILL_LEVEL, type SkillId, SKILLS } from "@/content/skills";
import { Rng } from "@/game/sim/rng";
import type { TrainingStationId } from "@/game/sim/training-room";

export const TRAINING_HOURS = 12;

/** Hours to reach each level: learning a new skill (0 → 1) costs 2, then each level costs one more. */
export const LEVEL_COSTS = [2, 3, 4, 5, 6] as const;

/** The skill each Training Center station teaches. */
export const STATION_SKILL: Record<TrainingStationId, SkillId> = {
  archery: "archery",
  knives: "knives",
  spears: "spear",
  swords: "sword",
  weights: "axe",
  climbing: "climbing",
  knots: "knots",
  snares: "snares",
  camouflage: "camouflage",
  edible_plants: "edible_plants",
  fire_starting: "fire_starting",
  hand_to_hand: "hand_to_hand",
  shelter: "shelter",
  first_aid: "first_aid",
  tracking: "tracking",
  swimming: "swimming",
};

/** The station that teaches a skill, if any (trident has none; it's a District 4 specialty). */
export function stationForSkill(skill: string): TrainingStationId | null {
  return (Object.entries(STATION_SKILL).find(([, s]) => s === skill)?.[0] as TrainingStationId | undefined) ?? null;
}

export function costToNextLevel(level: number): number | null {
  return level >= MAX_SKILL_LEVEL ? null : LEVEL_COSTS[level];
}

export function hoursSpent(hoursPerSkill: Record<string, number>): number {
  return Object.values(hoursPerSkill).reduce((sum, h) => sum + h, 0);
}

export type TrainResult =
  | { ok: true; skills: Record<string, number>; hoursPerSkill: Record<string, number>; hoursLeft: number; level: number }
  | { ok: false; error: string };

/** Spends hours on one level of a skill. Pure; the server runs it against saved state. */
export function trainSkill(
  skills: Record<string, number>,
  hoursPerSkill: Record<string, number>,
  skill: SkillId,
  totalHours = TRAINING_HOURS,
): TrainResult {
  const level = skills[skill] ?? 0;
  const cost = costToNextLevel(level);
  if (cost === null) return { ok: false, error: "You've mastered this station." };
  const left = totalHours - hoursSpent(hoursPerSkill);
  if (cost > left) return { ok: false, error: `That takes ${cost} hours and you have ${left} left.` };
  const nextHours = { ...hoursPerSkill, [skill]: (hoursPerSkill[skill] ?? 0) + cost };
  return {
    ok: true,
    skills: { ...skills, [skill]: level + 1 },
    hoursPerSkill: nextHours,
    hoursLeft: totalHours - hoursSpent(nextHours),
    level: level + 1,
  };
}

/**
 * How a computer-controlled tribute spends its 12 hours: it specialises in its best skills
 * (Careers in their best combat skill), using the same costs as the player. Deterministic.
 */
export function trainNpc(start: Partial<Record<SkillId, number>>, seed: number, career: boolean): Record<string, number> {
  const rng = new Rng(seed);
  let skills: Record<string, number> = { ...start };
  let hours: Record<string, number> = {};
  const ranked = (Object.entries(skills) as [SkillId, number][])
    .filter(([id]) => stationForSkill(id) && (!career || isCombatSkill(id) || rng.chance(0.3)))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const focus = ranked.slice(0, 2).map(([id]) => id);
  const extras = SKILLS.filter((s) => stationForSkill(s.id) && !focus.includes(s.id)).map((s) => s.id);
  focus.push(rng.pick(extras));
  for (let guard = 0; guard < 20; guard++) {
    const affordable = focus.filter((id) => {
      const cost = costToNextLevel(skills[id] ?? 0);
      return cost !== null && cost <= TRAINING_HOURS - hoursSpent(hours);
    });
    if (affordable.length === 0) break;
    // Careers pour nearly everything into their best weapon; others spread out a little more.
    const pick = rng.chance(career ? 0.9 : 0.65) ? affordable[0] : rng.pick(affordable);
    const result = trainSkill(skills, hours, pick);
    if (!result.ok) break;
    skills = result.skills;
    hours = result.hoursPerSkill;
  }
  return skills;
}

/** A tribute's best skills, highest first (ties broken by name for stable output). */
export function bestSkills(skills: Record<string, number>, n = 2): { skill: string; level: number }[] {
  return Object.entries(skills)
    .filter(([, level]) => level > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([skill, level]) => ({ skill, level }));
}
