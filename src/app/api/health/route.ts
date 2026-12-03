import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { resolveProviderName } from "@/ai";
import { db } from "@/db";

export async function GET() {
  await connection();
  let database = "ok";
  try {
    await db.execute(sql`select 1`);
  } catch {
    database = "unreachable";
  }
  return Response.json(
    { ok: database === "ok", database, aiProvider: resolveProviderName() },
    { status: database === "ok" ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
