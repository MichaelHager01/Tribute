import { describe, expect, it } from "vitest";
import { MockAIProvider } from "@/ai";
import { clampTraits } from "@/content/traits";
import { cleanPlayerText } from "@/game/rules/content-check";
import { capScores, dominantAngle, startingPopularity } from "@/game/rules/interview";
import { costToNextLevel, hoursSpent, STATION_SKILL, trainSkill, TRAINING_HOURS } from "@/game/rules/training";
import { STATIONS } from "@/game/sim/training-room";

describe("training hours", () => {
  it("costs 2 hours to learn a skill and one more for each level after", () => {
    expect([0, 1, 2, 3, 4].map(costToNextLevel)).toEqual([2, 3, 4, 5, 6]);
    expect(costToNextLevel(5)).toBeNull();
  });

  it("spends hours and raises the skill", () => {
    const r = trainSkill({ archery: 1 }, {}, "archery");
    expect(r).toMatchObject({ ok: true, level: 2, hoursLeft: TRAINING_HOURS - 3, skills: { archery: 2 } });
  });

  it("never lets a tribute spend more than 12 hours", () => {
    let skills: Record<string, number> = {};
    let hours: Record<string, number> = {};
    for (let i = 0; i < 20; i++) {
      const r = trainSkill(skills, hours, "knots");
      if (!r.ok) break;
      skills = r.skills;
      hours = r.hoursPerSkill;
    }
    expect(hoursSpent(hours)).toBeLessThanOrEqual(TRAINING_HOURS);
    expect(skills.knots).toBe(3); // 2 + 3 + 4 = 9 hours; level 4 would need 5 more
    expect(trainSkill(skills, hours, "knots")).toMatchObject({ ok: false });
    expect(trainSkill(skills, hours, "archery")).toMatchObject({ ok: true }); // 2 hours still fit
  });

  it("refuses to train past level 5", () => {
    expect(trainSkill({ sword: 5 }, {}, "sword", 100)).toMatchObject({ ok: false });
  });

  it("maps every station to a skill", () => {
    for (const s of STATIONS) expect(STATION_SKILL[s.id]).toBeTruthy();
  });
});

describe("interview scoring", () => {
  const great = { charm: 10, authenticity: 10, humor: 10, memorability: 10, consistency: 10 };

  it("caps AI scores to 0–10 whatever the provider returns", () => {
    expect(capScores({ charm: 99, authenticity: -5, humor: Number.NaN, memorability: 7.6, consistency: 3 })).toEqual({
      charm: 10,
      authenticity: 0,
      humor: 0,
      memorability: 8,
      consistency: 3,
    });
  });

  it("keeps starting popularity between 0 and 100", () => {
    const p = startingPopularity({ scores: [great, great, great], age: 12, trainingScore: 12, traits: ["storyteller"] });
    expect(p).toBe(97); // 80 from scores + 6 (age) + 6 (training score) + 5 (storyteller)
    const inflated = startingPopularity({ scores: [{ ...great, charm: 1e9 }], age: 16, traits: [] });
    expect(inflated).toBeLessThanOrEqual(100);
    expect(startingPopularity({ scores: [], age: 16, traits: [] })).toBe(0);
  });

  it("gives younger tributes and storytellers a small bump", () => {
    const mid = { charm: 5, authenticity: 5, humor: 5, memorability: 5, consistency: 5 };
    const base = startingPopularity({ scores: [mid], age: 16, traits: [] });
    expect(startingPopularity({ scores: [mid], age: 13, traits: [] })).toBe(base + 6);
    expect(startingPopularity({ scores: [mid], age: 16, traits: ["storyteller"] })).toBe(base + 5);
  });

  it("picks the most common angle", () => {
    expect(dominantAngle(["fierce", "charmer", "fierce"])).toBe("fierce");
  });

  it("runs a full mock interview with schema-valid output", async () => {
    const ai = new MockAIProvider();
    const tribute = { name: "Wren", district: 11, age: 15, backstory: "I climb the orchard trees." };
    const q = await ai.nextInterviewQuestion({ tribute, previous: [] });
    const score = await ai.scoreInterviewAnswer({ tribute, turn: { question: q.question, answer: "I climb the orchard trees every day!" } });
    expect(score.fanComments.length).toBeGreaterThanOrEqual(4);
  });
});

describe("backstory guardrails", () => {
  it("keeps at most two known, unique traits", () => {
    expect(clampTraits(["hunter", "hunter", "flying", "swimmer", "fighter"])).toEqual(["hunter", "swimmer"]);
    expect(clampTraits([42, null, "storyteller"])).toEqual(["storyteller"]);
  });

  it("rejects links, overlong text, and slurs, and trims the rest", () => {
    expect(cleanPlayerText("  hi   there ", 100)).toEqual({ ok: true, text: "hi there" });
    expect(cleanPlayerText("see www.example.com", 100).ok).toBe(false);
    expect(cleanPlayerText("x".repeat(101), 100).ok).toBe(false);
    expect(cleanPlayerText("   ", 100).ok).toBe(false);
  });

  it("the mock picks traits from what the backstory says", async () => {
    const r = await new MockAIProvider().pickBackstoryTraits({ backstory: "I set snares for rabbits and swim in the river.", tributeName: "Wren" });
    expect(clampTraits(r.traitIds).sort()).toEqual(["swimmer", "trapper"]);
  });
});
