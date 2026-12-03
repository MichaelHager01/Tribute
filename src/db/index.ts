import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { tributePool?: Pool };

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local first.");
  }
  return new Pool({ connectionString, max: 10 });
}

// Reuse one pool across hot reloads in development.
const pool = globalForDb.tributePool ?? createPool();
if (process.env.NODE_ENV !== "production") globalForDb.tributePool = pool;

export const db = drizzle(pool, { schema });
export type Db = typeof db;
