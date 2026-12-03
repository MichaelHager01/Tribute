import { describe, expect, it } from "vitest";
import { DISTRICTS } from "@/content/districts";
import { clampStartingSkills, rollStartingSkills, STARTING_SKILL_CAPS, totalSkillLevels } from "@/game/rules/starting-skills";
import { rollNewTribute } from "@/game/rules/new-tribute";

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 1);

describe("rollStartingSkills", () => {
  it("is deterministic for the same district and seed", () => {
    expect(rollStartingSkills(12, 42)).toEqual(rollStartingSkills(12, 42));
  });

  it("varies between tributes of the same district", () => {
    const distinct = new Set(SEEDS.map((s) => JSON.stringify(rollStartingSkills(11, s))));
    expect(distinct.size).toBeGreaterThan(5);
  });

  it("only picks skills from the district's profile (careers may add a combat level)", () => {
    for (const district of DISTRICTS) {
      for (const seed of SEEDS.slice(0, 50)) {
        for (const id of Object.keys(rollStartingSkills(district.number, seed))) {
          expect(Object.keys(district.skillProfile)).toContain(id);
        }
      }
    }
  });

  it("stays within the caps for every district", () => {
    for (const district of DISTRICTS) {
      const maxTotal = STARTING_SKILL_CAPS.maxTotal + (district.career ? STARTING_SKILL_CAPS.careerBonusTotal : 0);
      const maxLevel = STARTING_SKILL_CAPS.maxLevel + (district.career ? 1 : 0);
      for (const seed of SEEDS) {
        const skills = rollStartingSkills(district.number, seed);
        expect(totalSkillLevels(skills)).toBeGreaterThan(0);
        expect(totalSkillLevels(skills)).toBeLessThanOrEqual(maxTotal);
        for (const level of Object.values(skills)) expect(level).toBeLessThanOrEqual(maxLevel);
      }
    }
  });

  it("leans toward the district's top skills", () => {
    const counts: Record<string, number> = {};
    for (const seed of SEEDS) for (const id of Object.keys(rollStartingSkills(4, seed))) counts[id] = (counts[id] ?? 0) + 1;
    expect(counts.swimming).toBeGreaterThan(counts.spear ?? 0);
  });
});

describe("clampStartingSkills", () => {
  it("drops unknown skills and enforces level and total caps", () => {
    const clamped = clampStartingSkills({ archery: 5, sword: 4, flying: 3, knots: 2, swimming: 1 }, false);
    expect(clamped).not.toHaveProperty("flying");
    expect(Math.max(...Object.values(clamped))).toBeLessThanOrEqual(STARTING_SKILL_CAPS.maxLevel);
    expect(totalSkillLevels(clamped)).toBe(STARTING_SKILL_CAPS.maxTotal);
  });

  it("ignores non-numeric levels", () => {
    expect(clampStartingSkills({ archery: "5", knots: Number.NaN }, false)).toEqual({});
  });
});

describe("rollNewTribute", () => {
  it("assigns new accounts to District 10, 11, or 12 and never the victors-only arena", () => {
    const districts = new Set<number>();
    for (const seed of SEEDS) {
      const { district, arena } = rollNewTribute(seed, [10, 11, 12]);
      districts.add(district);
      expect(arena.victorsOnly).toBeFalsy();
    }
    expect([...districts].sort()).toEqual([10, 11, 12]);
  });

  it("ignores districts outside the starting pool", () => {
    for (const seed of SEEDS.slice(0, 50)) expect([10, 11, 12]).toContain(rollNewTribute(seed, [1, 2]).district);
  });
});
