import { describe, expect, it } from "vitest";
import { MockAIProvider } from "@/ai";
import { getDistrict } from "@/content/districts";
import { oddsBoard } from "@/game/rules/odds";
import { npcSession, sessionNarration, trainingScore, validDemonstration } from "@/game/rules/private-session";
import { generateRoster } from "@/game/rules/roster";

const base = { skills: { archery: 3, climbing: 2 }, build: "average" as const, demonstrated: ["archery"], boldMove: false };

describe("private Gamemaker session", () => {
  it("scores 1–12 and rewards higher skill levels", () => {
    const seeds = Array.from({ length: 200 }, (_, i) => i + 1);
    const avg = (skills: Record<string, number>) => seeds.reduce((sum, s) => sum + trainingScore({ ...base, skills }, s), 0) / seeds.length;
    for (const s of seeds) {
      const score = trainingScore(base, s);
      expect(score).toBeGreaterThanOrEqual(1);
      expect(score).toBeLessThanOrEqual(12);
    }
    expect(avg({ archery: 5 })).toBeGreaterThan(avg({ archery: 3 }));
    expect(avg({ archery: 3 })).toBeGreaterThan(avg({ archery: 0 }));
  });

  it("makes the bold move a gamble with a wider spread", () => {
    const seeds = Array.from({ length: 300 }, (_, i) => i + 1);
    const spread = (bold: boolean) => {
      const scores = seeds.map((s) => trainingScore({ ...base, boldMove: bold }, s));
      return Math.max(...scores) - Math.min(...scores);
    };
    expect(spread(true)).toBeGreaterThan(spread(false));
  });

  it("is deterministic and only accepts one or two known skills", () => {
    expect(trainingScore(base, 9)).toBe(trainingScore(base, 9));
    expect(validDemonstration(["archery"])).toBe(true);
    expect(validDemonstration(["archery", "climbing"])).toBe(true);
    expect(validDemonstration([])).toBe(false);
    expect(validDemonstration(["archery", "archery"])).toBe(false);
    expect(validDemonstration(["archery", "climbing", "knots"])).toBe(false);
    expect(validDemonstration(["flying"])).toBe(false);
  });

  it("gives Careers higher scores than everyone else on average", () => {
    let careers = 0;
    let careerN = 0;
    let others = 0;
    let otherN = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const t of generateRoster(seed, { district: 12, gender: "female" })) {
        const { score } = npcSession(t, seed);
        if (getDistrict(t.district).career) {
          careers += score;
          careerN++;
        } else {
          others += score;
          otherN++;
        }
      }
    }
    expect(careers / careerN).toBeGreaterThan(others / otherN + 1.5);
    expect(careers / careerN).toBeGreaterThanOrEqual(7);
  });

  it("narrates the session and ends with the dismissal", () => {
    const lines = sessionNarration({ ...base, boldMove: true }, 11);
    expect(lines.join(" ")).toContain("punch bowl");
    expect(lines.at(-1)).toContain("dismissed");
  });
});

describe("training score in the interview and the odds", () => {
  it("Caesar asks about the training score second, between backstory questions", async () => {
    const ai = new MockAIProvider();
    const tribute = { name: "Wren", district: 11, age: 15, backstory: "My mother bakes bread. My token is a brass button.", trainingScore: 10 };
    const q1 = (await ai.nextInterviewQuestion({ tribute, previous: [] })).question;
    const q2 = (await ai.nextInterviewQuestion({ tribute, previous: [{ question: q1, answer: "..." }] })).question;
    const q3 = (await ai.nextInterviewQuestion({ tribute, previous: [{ question: q1, answer: "" }, { question: q2, answer: "" }] })).question;
    expect(q1).toContain("mother");
    expect(q2).toContain("training score of 10");
    expect(q3).toContain("brass button");
  });

  it("makes higher training scores shorter odds", () => {
    const entry = (id: string, trainingScore: number) => ({ id, name: id, district: 11, age: 16, trainingScore, skills: { climbing: 2 }, popularity: 40 });
    const board = oddsBoard([entry("low", 3), entry("mid", 7), entry("high", 11)]);
    expect(board.map((e) => e.id)).toEqual(["high", "mid", "low"]);
    expect(board.reduce((s, e) => s + e.probability, 0)).toBeCloseTo(1);
    expect(board[2].odds).toMatch(/to 1/);
  });
});
