import { describe, expect, it } from "vitest";
import { MockAIProvider } from "@/ai";
import { backstoryQuestions, extractBackstoryDetails } from "@/ai/backstory-details";

const BACKSTORY =
  "My mother runs the pickers' kitchen at the edge of the orchards. I've climbed every tree in our row since I was six, and I set snares along the fence for rabbits. My token is a carved wooden pear my little brother made.";

describe("extractBackstoryDetails", () => {
  it("pulls family, token, places, and skills from what the player wrote", () => {
    const d = extractBackstoryDetails(BACKSTORY);
    expect(d.family).toEqual(["mother", "little brother"]);
    expect(d.token).toBe("carved wooden pear my little brother made");
    expect(d.places).toEqual(expect.arrayContaining(["the orchards", "the kitchen", "the fence"]));
    expect(d.skills).toEqual(expect.arrayContaining(["setting snares", "climbing"]));
  });

  it("finds a token written the other way round", () => {
    expect(extractBackstoryDetails("I wear my grandfather's pocket watch as my token.").token).toBe("grandfather's pocket watch");
  });

  it("returns nothing for an empty backstory", () => {
    expect(extractBackstoryDetails("")).toEqual({ family: [], token: null, places: [], skills: [] });
    expect(backstoryQuestions("Wren", 11, "")).toEqual([]);
  });
});

describe("Caesar's interview questions (mock provider)", () => {
  const ai = new MockAIProvider();
  const tribute = { name: "Wren", district: 11, age: 15, backstory: BACKSTORY };

  it("asks three different questions, each quoting the backstory", async () => {
    const previous: { question: string; answer: string }[] = [];
    for (let i = 0; i < 3; i++) {
      const { question } = await ai.nextInterviewQuestion({ tribute, previous });
      previous.push({ question, answer: "..." });
    }
    const questions = previous.map((p) => p.question);
    expect(new Set(questions).size).toBe(3);
    expect(questions[0]).toContain("mother");
    expect(questions[1]).toContain("carved wooden pear your little brother made");
    expect(questions[2]).toContain("orchards");
  });

  it("falls back to stock questions when the backstory has no details", async () => {
    const { question } = await ai.nextInterviewQuestion({ tribute: { ...tribute, backstory: "I keep to myself." }, previous: [] });
    expect(question.length).toBeGreaterThan(10);
  });
});
