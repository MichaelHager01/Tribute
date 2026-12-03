import "server-only";
import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiUsage } from "@/db/schema";
import { guardedProvider, MockAIProvider, resolveProviderName, type AIProvider } from "@/ai";

const mock = new MockAIProvider();

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function dailyLimit(env: Record<string, string | undefined> = process.env): number {
  const n = Number.parseInt(env.AI_DAILY_LIMIT ?? "", 10);
  return Number.isFinite(n) && n >= 0 ? n : 50;
}

/** Counts one AI call against the account's daily limit. Returns false once the limit is reached. */
async function consumeCall(userId: string): Promise<boolean> {
  const limit = dailyLimit();
  await db.insert(aiUsage).values({ userId, day: today(), callCount: 0 }).onConflictDoNothing();
  const updated = await db
    .update(aiUsage)
    .set({ callCount: sql`${aiUsage.callCount} + 1` })
    .where(and(eq(aiUsage.userId, userId), eq(aiUsage.day, today()), lt(aiUsage.callCount, limit)))
    .returning({ n: aiUsage.callCount });
  return updated.length === 1;
}

/**
 * The provider to use for this account: every real call is counted against the daily limit and
 * schema-checked, and the free mock answers once the limit is used up or a call fails. Mock calls
 * don't count against the limit.
 */
export async function aiFor(userId: string): Promise<AIProvider> {
  if (resolveProviderName() === "mock") return mock;
  return guardedProvider(process.env, () => consumeCall(userId));
}
