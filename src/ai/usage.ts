import "server-only";
import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiUsage } from "@/db/schema";
import { getAIProvider, MockAIProvider, resolveProviderName, withSchemaFallback, type AIProvider } from "@/ai";

const mock = new MockAIProvider();

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Counts one AI call against the account's daily limit. Returns false once the limit is reached. */
async function consumeCall(userId: string): Promise<boolean> {
  const limit = Number.parseInt(process.env.AI_DAILY_LIMIT ?? "50", 10);
  await db.insert(aiUsage).values({ userId, day: today(), callCount: 0 }).onConflictDoNothing();
  const updated = await db
    .update(aiUsage)
    .set({ callCount: sql`${aiUsage.callCount} + 1` })
    .where(and(eq(aiUsage.userId, userId), eq(aiUsage.day, today()), lt(aiUsage.callCount, limit)))
    .returning({ n: aiUsage.callCount });
  return updated.length === 1;
}

/**
 * The provider to use for this account right now: schema-checked with mock fallback, and the
 * free mock once the daily limit is used up. Mock calls don't count against the limit.
 */
export async function aiFor(userId: string): Promise<AIProvider> {
  if (resolveProviderName() === "mock") return mock;
  if (!(await consumeCall(userId))) return mock;
  return withSchemaFallback(getAIProvider());
}
