/**
 * Minimal JSON-completion clients for OpenAI and Anthropic over plain `fetch`. Each returns the
 * model's JSON as `unknown`; callers validate it with zod. Errors never carry the API key.
 */

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export type JsonRequest = {
  /** Feature name, used as the tool name for Anthropic and in error messages. */
  task: string;
  system: string;
  user: string;
  /** JSON Schema for the expected object (from zod). */
  schema: Record<string, unknown>;
  maxTokens?: number;
};

export type JsonTransport = (req: JsonRequest) => Promise<unknown>;

export type TransportOptions = {
  apiKey: string;
  model: string;
  timeoutMs: number;
  fetch?: FetchLike;
  baseUrl?: string;
};

export const DEFAULT_MODELS = { openai: "gpt-5-mini", anthropic: "claude-haiku-4-5" } as const;
export const DEFAULT_TIMEOUT_MS = 12_000;

export class AIRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AIRequestError";
  }
}

const KEY_LIKE = /\b(sk-(?:ant-)?[A-Za-z0-9_-]{6,}|key-[A-Za-z0-9_-]{6,})/g;

/** Strips anything that looks like an API key, plus the configured keys themselves. */
export function redactSecrets(text: string, secrets: (string | undefined)[] = []): string {
  let out = text;
  for (const s of secrets) if (s && s.length >= 6) out = out.split(s).join("[redacted]");
  return out.replace(KEY_LIKE, "[redacted]");
}

async function postJson(url: string, headers: Record<string, string>, body: unknown, opts: TransportOptions, task: string): Promise<unknown> {
  const doFetch: FetchLike = opts.fetch ?? ((u, i) => fetch(u, i));
  let res: Response;
  try {
    res = await doFetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new AIRequestError(timedOut ? `${task}: timed out after ${opts.timeoutMs} ms` : `${task}: request failed`);
  }
  if (!res.ok) {
    // Vendors echo masked keys in some error bodies; only the status is kept.
    throw new AIRequestError(`${task}: HTTP ${res.status}`);
  }
  try {
    return await res.json();
  } catch {
    throw new AIRequestError(`${task}: response was not JSON`);
  }
}

function parseModelJson(text: unknown, task: string): unknown {
  if (typeof text !== "string") throw new AIRequestError(`${task}: no text in response`);
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    throw new AIRequestError(`${task}: model output was not valid JSON`);
  }
}

/** OpenAI Chat Completions in JSON mode. The schema goes in the system prompt; zod checks the result. */
export function openAITransport(opts: TransportOptions): JsonTransport {
  const url = `${opts.baseUrl ?? "https://api.openai.com/v1"}/chat/completions`;
  return async (req) => {
    const data = (await postJson(
      url,
      { authorization: `Bearer ${opts.apiKey}` },
      {
        model: opts.model,
        response_format: { type: "json_object" },
        max_completion_tokens: req.maxTokens ?? 800,
        messages: [
          { role: "system", content: `${req.system}\n\nReply with one JSON object matching this JSON Schema:\n${JSON.stringify(req.schema)}` },
          { role: "user", content: req.user },
        ],
      },
      opts,
      req.task,
    )) as { choices?: { message?: { content?: unknown } }[] };
    return parseModelJson(data.choices?.[0]?.message?.content, req.task);
  };
}

/** Anthropic Messages API with one forced tool, so the reply is the tool's structured input. */
export function anthropicTransport(opts: TransportOptions): JsonTransport {
  const url = `${opts.baseUrl ?? "https://api.anthropic.com/v1"}/messages`;
  return async (req) => {
    const tool = req.task.replace(/[^a-zA-Z0-9_-]/g, "_");
    const data = (await postJson(
      url,
      { "x-api-key": opts.apiKey, "anthropic-version": "2023-06-01" },
      {
        model: opts.model,
        max_tokens: req.maxTokens ?? 800,
        system: req.system,
        messages: [{ role: "user", content: req.user }],
        tools: [{ name: tool, description: `Return the ${req.task} result.`, input_schema: req.schema }],
        tool_choice: { type: "tool", name: tool },
      },
      opts,
      req.task,
    )) as { content?: { type?: string; name?: string; input?: unknown; text?: unknown }[] };
    const block = data.content?.find((c) => c.type === "tool_use" && c.name === tool);
    if (block && block.input && typeof block.input === "object") return block.input;
    // Some models answer in text despite the forced tool; accept it only if it's clean JSON.
    return parseModelJson(data.content?.find((c) => c.type === "text")?.text, req.task);
  };
}
