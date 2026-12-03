import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE } from "@/content/appearance";
import { answerStrength, crowdReactionFor } from "@/game/interview/crowd-reaction";
import { drawStage, layoutAudience, memberPose, reactionLevel, STAGE_SIZE, type StageCtx } from "@/game/interview/stage-renderer";

const scores = (n: number) => ({ charm: n, authenticity: n, humor: n, memorability: n, consistency: n });

// The five lines the mock provider returns, plus the kinds of lines a real AI provider writes.
describe("crowd reaction from the interview's returned reaction and scores", () => {
  it("reads the mood from the reaction text", () => {
    expect(crowdReactionFor("The crowd roars with laughter.", scores(7)).mood).toBe("laugh");
    expect(crowdReactionFor("A hush falls over the audience.", scores(6)).mood).toBe("silence");
    expect(crowdReactionFor("Gasps ripple through the seats.", scores(6)).mood).toBe("gasp");
    expect(crowdReactionFor("Warm applause fills the hall.", scores(6)).mood).toBe("cheer");
    expect(crowdReactionFor("The Capitol boos and jeers.", scores(6)).mood).toBe("boo");
    expect(crowdReactionFor("The audience leaps to its feet with a standing ovation!", scores(9)).mood).toBe("cheer");
  });

  it("boos a flop the text only calls lukewarm, but not a decent answer", () => {
    expect(crowdReactionFor("Scattered, polite clapping.", scores(2))).toMatchObject({ mood: "boo", label: "The clapping turns to boos" });
    expect(crowdReactionFor("Scattered, polite clapping.", scores(6))).toMatchObject({ mood: "cheer", label: "The crowd cheers" });
  });

  it("falls back to the score when the text names no mood", () => {
    expect(crowdReactionFor("Caesar winks at the crowd.", scores(8)).mood).toBe("cheer");
    expect(crowdReactionFor("Caesar winks at the crowd.", scores(5)).mood).toBe("silence");
    expect(crowdReactionFor("Caesar winks at the crowd.", scores(1)).mood).toBe("boo");
  });

  it("scales intensity with the score: louder cheers for better answers, louder boos for worse", () => {
    const cheer = [2, 5, 8, 10].map((n) => crowdReactionFor("Warm applause fills the hall.", scores(n)).intensity);
    expect(cheer).toEqual([...cheer].sort((a, b) => a - b));
    expect(cheer[3]).toBe(1);
    const boo = [0, 2, 3].map((n) => crowdReactionFor("Boos rain down.", scores(n)).intensity);
    expect(boo).toEqual([...boo].sort((a, b) => b - a));
    expect(crowdReactionFor("Scattered, polite clapping.", scores(8)).intensity).toBeLessThan(
      crowdReactionFor("Warm applause fills the hall.", scores(8)).intensity,
    );
  });

  it("uses the same caps as scoring, so out-of-range AI scores can't overdrive the crowd", () => {
    expect(answerStrength(scores(50))).toBe(1);
    expect(answerStrength(scores(-5))).toBe(0);
    expect(answerStrength(undefined)).toBe(0.5);
  });
});

describe("interview stage", () => {
  const members = layoutAudience(74);

  it("fills the hall with a seeded Capitol audience, back rows smaller than front", () => {
    expect(members.length).toBeGreaterThan(250);
    expect(layoutAudience(74)).toEqual(members);
    const back = members.filter((m) => m.row === 0);
    const front = members.filter((m) => m.row === 8);
    expect(back.every((m) => m.u === 1)).toBe(true);
    expect(front.every((m) => m.u === 2)).toBe(true);
  });

  it("swells, holds, then settles each reaction", () => {
    expect(reactionLevel(1, 0)).toBe(0);
    expect(reactionLevel(1, 1000)).toBe(1);
    expect(reactionLevel(0.5, 3000)).toBe(0.5);
    expect(reactionLevel(1, 20_000)).toBeCloseTo(0.35);
  });

  it("acts out each mood, with more of the hall joining in at higher intensity", () => {
    const joined = (mood: Parameters<typeof memberPose>[1], level: number, arms: string) =>
      members.filter((m) => memberPose(m, mood, level, 1234).arms === arms).length / members.length;
    expect(joined("cheer", 1, "up")).toBeGreaterThan(0.95);
    expect(joined("cheer", 0.2, "up")).toBeLessThan(0.3);
    expect(joined("laugh", 0.9, "belly")).toBeGreaterThan(0.8);
    expect(joined("gasp", 0.9, "face")).toBeGreaterThan(0.8);
    expect(joined("boo", 0.9, "thumbs")).toBeGreaterThan(0.8);
    expect(members.every((m) => memberPose(m, "silence", 1, 1234).arms === "down")).toBe(true);
  });

  it("draws inside the frame, busier for a big cheer than a quiet hall", () => {
    const fake = () => {
      let calls = 0;
      let outside = 0;
      const ctx: StageCtx = {
        fillStyle: "",
        globalAlpha: 1,
        fillRect(x: number, y: number, w: number, h: number) {
          calls++;
          if (x + w < 0 || y + h < 0 || x > STAGE_SIZE.width || y > STAGE_SIZE.height) outside++;
        },
      } as StageCtx;
      return { ctx, count: () => calls, outside: () => outside };
    };
    const frame = { t: 2000, members, tribute: DEFAULT_APPEARANCE, speaker: null };
    const loud = fake();
    drawStage(loud.ctx, { ...frame, mood: "cheer", level: 1 });
    const quiet = fake();
    drawStage(quiet.ctx, { ...frame, mood: "silence", level: 1 });
    expect(loud.count()).toBeGreaterThan(quiet.count());
    expect(loud.outside()).toBe(0);
    expect(loud.ctx.globalAlpha).toBe(1);
  });
});
