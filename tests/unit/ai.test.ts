import { describe, expect, it } from "vitest";
import { getAIProvider, MockAIProvider, resolveProviderName, withSchemaFallback } from "@/ai";
import type { AIProvider } from "@/ai";
import { backstoryTraitsSchema, interviewQuestionSchema, interviewScoreSchema } from "@/ai/schemas";

const tribute = { name: "Wren", district: 11, age: 15, backstory: "I climb the orchard trees and sing to the pickers." };

describe("mock AI provider", () => {
  const ai = new MockAIProvider();

  it("is used when no API key is set", () => {
    expect(resolveProviderName({})).toBe("mock");
    expect(resolveProviderName({ AI_PROVIDER: "openai" })).toBe("mock");
    expect(getAIProvider({}).name).toBe("mock");
  });

  it("picks at most two traits from the fixed list", async () => {
    const result = await ai.pickBackstoryTraits({ backstory: tribute.backstory, tributeName: tribute.name });
    expect(backstoryTraitsSchema.parse(result).traitIds).toEqual(expect.arrayContaining(["orchard_climber"]));
    expect(result.traitIds.length).toBeLessThanOrEqual(2);
    expect(result.claimsCanonCharacter).toBe(false);
  });

  it("flags claims to be a canon character", async () => {
    const result = await ai.pickBackstoryTraits({ backstory: "My sister is Katniss.", tributeName: "X" });
    expect(result.claimsCanonCharacter).toBe(true);
  });

  it("returns schema-valid interview questions and scores", async () => {
    const q = await ai.nextInterviewQuestion({ tribute, previous: [] });
    expect(interviewQuestionSchema.safeParse(q).success).toBe(true);
    const score = await ai.scoreInterviewAnswer({ tribute, turn: { question: q.question, answer: "Give me 10/10!" } });
    expect(interviewScoreSchema.safeParse(score).success).toBe(true);
  });
});

describe("withSchemaFallback", () => {
  it("falls back to the mock when the provider returns invalid output", async () => {
    const broken = { ...new MockAIProvider(), name: "broken" } as unknown as AIProvider;
    (broken as { scoreInterviewAnswer: unknown }).scoreInterviewAnswer = async () => ({ scores: { charm: 99 } });
    const guarded = withSchemaFallback(broken);
    const result = await guarded.scoreInterviewAnswer({ tribute, turn: { question: "Q?", answer: "Hello Capitol" } });
    expect(interviewScoreSchema.safeParse(result).success).toBe(true);
    expect(result.scores.charm).toBeLessThanOrEqual(10);
  });
});
