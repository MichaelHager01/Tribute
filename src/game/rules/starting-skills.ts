import { getDistrict } from "@/content/districts";
import { isCombatSkill, MAX_SKILL_LEVEL, SKILL_IDS, type SkillId } from "@/content/skills";
import { Rng } from "@/game/sim/rng";

export type SkillLevels = Partial<Record<SkillId, number>>;

/** Caps keep starting skills small next to training, which can reach level 5. */
export const STARTING_SKILL_CAPS = {
  maxLevel: 2,
  maxTotal: 4,
  /** Careers start with one extra combat skill level (plan 3.5). */
  careerBonusTotal: 1,
} as const;

function weightedPickWithout(rng: Rng, weights: [SkillId, number][]): SkillId {
  const total = weights.reduce((sum, [, w]) => sum + w, 0);
  let roll = rng.range(0, total);
  for (const [id, w] of weights) {
    roll -= w;
    if (roll < 0) return id;
  }
  return weights[weights.length - 1][0];
}

/**
 * Rolls starting skills from the district's skill profile. Deterministic for a given seed.
 * Used for player tributes (server-side) and computer-controlled tributes alike.
 */
export function rollStartingSkills(district: number, seed: number): SkillLevels {
  const rng = new Rng(seed);
  const profile = getDistrict(district);
  let pool = Object.entries(profile.skillProfile) as [SkillId, number][];
  const skillCount = rng.int(2, 3);
  const skills: SkillLevels = {};
  for (let i = 0; i < skillCount && pool.length > 0; i++) {
    const id = weightedPickWithout(rng, pool);
    pool = pool.filter(([other]) => other !== id);
    skills[id] = 1;
  }
  // One chance for a stronger start in a single skill.
  const picked = Object.keys(skills) as SkillId[];
  if (picked.length > 0 && rng.chance(0.4)) skills[rng.pick(picked)] = 2;

  if (profile.career) {
    const combat = picked.filter(isCombatSkill);
    const target = combat.length > 0 ? rng.pick(combat) : (Object.keys(profile.skillProfile).find(isCombatSkill) as SkillId);
    skills[target] = (skills[target] ?? 0) + 1;
  }
  return clampStartingSkills(skills, profile.career);
}

/** Server-side guard: enforces the caps on any starting-skill object, whatever its source. */
export function clampStartingSkills(input: Record<string, unknown>, career: boolean): SkillLevels {
  const maxTotal = STARTING_SKILL_CAPS.maxTotal + (career ? STARTING_SKILL_CAPS.careerBonusTotal : 0);
  const maxLevel = Math.min(MAX_SKILL_LEVEL, STARTING_SKILL_CAPS.maxLevel + (career ? 1 : 0));
  const out: SkillLevels = {};
  let total = 0;
  const entries = Object.entries(input)
    .filter(([id, level]) => (SKILL_IDS as readonly string[]).includes(id) && typeof level === "number" && Number.isFinite(level))
    .map(([id, level]) => [id as SkillId, Math.max(0, Math.min(maxLevel, Math.floor(level as number)))] as const)
    .sort((a, b) => b[1] - a[1]);
  for (const [id, level] of entries) {
    const allowed = Math.min(level, maxTotal - total);
    if (allowed <= 0) continue;
    out[id] = allowed;
    total += allowed;
  }
  return out;
}

export function totalSkillLevels(skills: SkillLevels): number {
  return Object.values(skills).reduce((sum, n) => sum + (n ?? 0), 0);
}
