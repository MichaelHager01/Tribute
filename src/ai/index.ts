import type { z } from "zod";
import { anthropicTransport, DEFAULT_MODELS, DEFAULT_TIMEOUT_MS, type FetchLike, openAITransport, redactSecrets } from "./http";
import { LlmProvider } from "./llm-provider";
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
export { LlmProvider } from "./llm-provider";

type Env = Record<string, string | undefined>;

const mock = new MockAIProvider();

function reason(error: unknown, env: Env): string {
  const message = error instanceof Error ? error.message : String(error);
  return redactSecrets(message, [env.OPENAI_API_KEY, env.ANTHROPIC_API_KEY]).slice(0, 200);
}

/**
 * Wraps a provider so every response is validated against its schema. Any error or invalid
 * output falls back to the mock result, so the game never breaks on a bad AI reply.
 */
export function withSchemaFallback(primary: AIProvider, fallback: AIProvider = mock, env: Env = process.env): AIProvider {
  if (primary === fallback) return primary;
  async function guarded<S extends z.ZodType>(task: string, schema: S, call: (p: AIProvider) => Promise<unknown>): Promise<z.infer<S>> {
    try {
      const parsed = schema.safeParse(await call(primary));
      if (parsed.success) return parsed.data;
      console.warn(`[ai] ${primary.name} ${task}: invalid output; using ${fallback.name}`);
    } catch (error) {
      console.warn(`[ai] ${primary.name} ${task}: ${reason(error, env)}; using ${fallback.name}`);
    }
    return schema.parse(await call(fallback));
  }
  return {
    name: `${primary.name}+fallback`,
    pickBackstoryTraits: (i) => guarded("backstory traits", backstoryTraitsSchema, (p) => p.pickBackstoryTraits(i)),
    nextInterviewQuestion: (i) => guarded("interview question", interviewQuestionSchema, (p) => p.nextInterviewQuestion(i)),
    scoreInterviewAnswer: (i) => guarded("interview score", interviewScoreSchema, (p) => p.scoreInterviewAnswer(i)),
    feedHighlight: (i) => guarded("feed highlight", feedHighlightSchema, (p) => p.feedHighlight(i)),
    gamesRecap: (i) => guarded("games recap", recapSchema, (p) => p.gamesRecap(i)),
    fanMail: (i) => guarded("fan mail", fanMailSchema, (p) => p.fanMail(i)),
  };
}

export type ProviderName = "mock" | "openai" | "anthropic";

/**
 * Picks the provider from whichever key is set. AI_PROVIDER can force "mock", or choose between
 * the two when both keys are set (OpenAI otherwise).
 */
export function resolveProviderName(env: Env = process.env): ProviderName {
  const requested = (env.AI_PROVIDER ?? "").trim().toLowerCase();
  const openai = Boolean(env.OPENAI_API_KEY?.trim());
  const anthropic = Boolean(env.ANTHROPIC_API_KEY?.trim());
  if (requested === "mock") return "mock";
  if (requested === "anthropic" && anthropic) return "anthropic";
  if (requested === "openai" && openai) return "openai";
  if (openai) return "openai";
  if (anthropic) return "anthropic";
  return "mock";
}

function timeoutMs(env: Env): number {
  const n = Number.parseInt(env.AI_TIMEOUT_MS ?? "", 10);
  return Number.isFinite(n) && n >= 1000 && n <= 60_000 ? n : DEFAULT_TIMEOUT_MS;
}

/** The raw provider for the configured key (unvalidated). Server-side only. */
export function getAIProvider(env: Env = process.env, fetchImpl?: FetchLike): AIProvider {
  const name = resolveProviderName(env);
  if (name === "openai") {
    const model = env.OPENAI_MODEL?.trim() || DEFAULT_MODELS.openai;
    return new LlmProvider(`openai:${model}`, openAITransport({ apiKey: env.OPENAI_API_KEY!.trim(), model, timeoutMs: timeoutMs(env), fetch: fetchImpl }));
  }
  if (name === "anthropic") {
    const model = env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODELS.anthropic;
    return new LlmProvider(`anthropic:${model}`, anthropicTransport({ apiKey: env.ANTHROPIC_API_KEY!.trim(), model, timeoutMs: timeoutMs(env), fetch: fetchImpl }));
  }
  return mock;
}

/**
 * Charges each real AI call against a budget (the per-account daily limit). When the budget says
 * no, the free mock answers instead and nothing is sent to the vendor.
 */
export function withCallBudget(primary: AIProvider, consume: () => Promise<boolean>, fallback: AIProvider = mock): AIProvider {
  const pick = async () => ((await consume()) ? primary : fallback);
  return {
    name: primary.name,
    pickBackstoryTraits: async (i) => (await pick()).pickBackstoryTraits(i),
    nextInterviewQuestion: async (i) => (await pick()).nextInterviewQuestion(i),
    scoreInterviewAnswer: async (i) => (await pick()).scoreInterviewAnswer(i),
    feedHighlight: async (i) => (await pick()).feedHighlight(i),
    gamesRecap: async (i) => (await pick()).gamesRecap(i),
    fanMail: async (i) => (await pick()).fanMail(i),
  };
}

/** Real provider, budgeted, then schema-checked with mock fallback. */
export function guardedProvider(env: Env, consume: () => Promise<boolean>, fetchImpl?: FetchLike): AIProvider {
  const real = getAIProvider(env, fetchImpl);
  if (real === mock) return mock;
  return withSchemaFallback(withCallBudget(real, consume), mock, env);
}
