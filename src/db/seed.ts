import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { parseInviteCodes } from "../lib/invite-codes";
import { inviteCodes } from "./schema";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const specs = parseInviteCodes(process.env.INVITE_CODES);
  if (specs.length === 0) {
    console.log("INVITE_CODES is empty; nothing to seed.");
    return;
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);
  try {
    await db
      .insert(inviteCodes)
      .values(specs)
      .onConflictDoUpdate({ target: inviteCodes.code, set: { maxUses: sql`excluded.max_uses` } });
    for (const spec of specs) console.log(`Invite code ${spec.code} (max ${spec.maxUses} sign-ups)`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
