import { MAX_SKILL_LEVEL, type SkillId } from "@/content/skills";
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
};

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
