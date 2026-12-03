import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { consumeInviteCode } from "@/lib/invite-codes";
import { INVITE_CODE_HEADER } from "@/lib/invite-header";

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:4317",
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema, usePlural: true }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    autoSignIn: true,
  },
  databaseHooks: {
    user: {
      create: {
        // Every way of creating a user passes through here, so this is the invite gate.
        before: async (user, ctx) => {
          const code = ctx?.headers?.get(INVITE_CODE_HEADER) ?? "";
          if (!(await consumeInviteCode(db, code))) {
            throw new APIError("FORBIDDEN", { message: "That invite code is not valid." });
          }
          return { data: user };
        },
        after: async (user) => {
          await db
            .insert(schema.profiles)
            .values({ userId: user.id, displayName: user.name })
            .onConflictDoNothing();
        },
      },
    },
  },
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
