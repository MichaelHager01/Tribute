import type { z } from "zod";
import { MockAIProvider } from "./mock-provider";
import {
  backstoryTraitsSchema,
  fanMailSchema,
  feedHighlightSchema,
  interviewQuestionSchema,
  interviewScoreSchema,
  recapSchema,
} from "./schemas";
import type { AIProvider } from "./types";

export type { AIProvider } from "./types";
export { MockAIProvider } from "./mock-provider";

const mock = new MockAIProvider();

/**
 * Wraps a provider so every response is validated against its schema. Any error or invalid
 * output falls back to the mock result, so the game never breaks on a bad AI reply.
 */
export function withSchemaFallback(primary: AIProvider, fallback: AIProvider = mock): AIProvider {
  if (primary === fallback) return primary;
  async function guarded<S extends z.ZodType>(schema: S, call: (p: AIProvider) => Promise<unknown>): Promise<z.infer<S>> {
    try {
      const parsed = schema.safeParse(await call(primary));
      if (parsed.success) return parsed.data;
      console.warn(`[ai] ${primary.name} returned invalid output; using ${fallback.name}`);
    } catch (error) {
      console.warn(`[ai] ${primary.name} failed; using ${fallback.name}`, error);
    }
    return schema.parse(await call(fallback));
  }
  return {
    name: `${primary.name}+fallback`,
    pickBackstoryTraits: (i) => guarded(backstoryTraitsSchema, (p) => p.pickBackstoryTraits(i)),
    nextInterviewQuestion: (i) => guarded(interviewQuestionSchema, (p) => p.nextInterviewQuestion(i)),
    scoreInterviewAnswer: (i) => guarded(interviewScoreSchema, (p) => p.scoreInterviewAnswer(i)),
    feedHighlight: (i) => guarded(feedHighlightSchema, (p) => p.feedHighlight(i)),
    gamesRecap: (i) => guarded(recapSchema, (p) => p.gamesRecap(i)),
    fanMail: (i) => guarded(fanMailSchema, (p) => p.fanMail(i)),
  };
}

export type ProviderName = "mock" | "openai" | "anthropic";

export function resolveProviderName(env: Record<string, string | undefined> = process.env): ProviderName {
  const requested = (env.AI_PROVIDER ?? "mock").toLowerCase();
  if (requested === "openai" && env.OPENAI_API_KEY) return "openai";
  if (requested === "anthropic" && env.ANTHROPIC_API_KEY) return "anthropic";
  return "mock";
}

/** Server-side entry point for all AI features. */
export function getAIProvider(env: Record<string, string | undefined> = process.env): AIProvider {
  const name = resolveProviderName(env);
  if (name !== "mock") {
    // Real OpenAI/Anthropic providers are milestone 4; until then a configured key still uses the mock.
    console.warn(`[ai] ${name} provider is not implemented yet; using mock`);
  }
  return mock;
}
