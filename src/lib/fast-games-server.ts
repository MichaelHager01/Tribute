import "server-only";
import { cookies } from "next/headers";
import { FAST_GAMES_COOKIE, fastGamesAvailable, resolveFastGames } from "./fast-games";

export async function fastGamesState(): Promise<{ available: boolean; on: boolean }> {
  const available = fastGamesAvailable(process.env.NODE_ENV);
  if (!available) return { available: false, on: false };
  const cookie = (await cookies()).get(FAST_GAMES_COOKIE)?.value;
  return { available, on: resolveFastGames({ nodeEnv: process.env.NODE_ENV, envFlag: process.env.TRIBUTE_FAST_GAMES, cookie }) };
}

/** Flips the switch. Refuses outside development, whatever the client sends. */
export async function setFastGamesCookie(on: boolean): Promise<boolean> {
  if (!fastGamesAvailable(process.env.NODE_ENV)) return false;
  (await cookies()).set(FAST_GAMES_COOKIE, on ? "1" : "0", { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 30 });
  return true;
}
