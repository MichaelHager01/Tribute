import { and, eq, lt, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { inviteCodes } from "@/db/schema";

export type InviteCodeSpec = { code: string; maxUses: number };

export function normalizeInviteCode(code: string): string {
  return code.trim().toUpperCase();
}

/** Parses INVITE_CODES, e.g. "PANEM-74:50,MOCKINGJAY" → [{PANEM-74, 50}, {MOCKINGJAY, 1}]. */
export function parseInviteCodes(raw: string | undefined): InviteCodeSpec[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [code, uses] = entry.split(":");
      const maxUses = uses === undefined ? 1 : Number.parseInt(uses, 10);
      if (!Number.isInteger(maxUses) || maxUses < 1) {
        throw new Error(`Invalid invite code entry "${entry}": uses must be a positive integer`);
      }
      return { code: normalizeInviteCode(code), maxUses };
    })
    .filter((spec) => spec.code.length > 0);
}

/** Atomically uses up one sign-up from a code. Returns false if the code is unknown or exhausted. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function consumeInviteCode(db: NodePgDatabase<any>, rawCode: string): Promise<boolean> {
  const code = normalizeInviteCode(rawCode);
  if (!code) return false;
  const updated = await db
    .update(inviteCodes)
    .set({ uses: sql`${inviteCodes.uses} + 1` })
    .where(and(eq(inviteCodes.code, code), lt(inviteCodes.uses, inviteCodes.maxUses)))
    .returning({ code: inviteCodes.code });
  return updated.length === 1;
}
