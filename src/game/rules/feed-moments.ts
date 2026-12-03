import { z } from "zod";

/** Big arena moments the Capitol Feed reacts to (plan section 7: highlights, never blocking). */
export const feedMomentSchema = z.object({
  kind: z.enum(["player_kill", "player_fell", "final_eight", "final_two", "victory"]),
  other: z.object({ name: z.string().min(1).max(60), district: z.number().int().min(1).max(12) }).optional(),
  cause: z.string().max(120).optional(),
});

export type FeedMoment = z.infer<typeof feedMomentSchema>;

/** At most this many AI highlights per Games, so one Games can't use up the daily AI limit. */
export const MAX_FEED_MOMENTS = 6;

/** Turns an arena UI event into a feed moment, or null for everyday events. */
export function feedMomentFor(event: string, payload: unknown, ctx: { tributeName: string; lastAlive: number | null }): FeedMoment | null {
  if (event === "cannon") {
    const c = payload as { name: string; district: number; cause: string; isPlayer: boolean };
    if (c.isPlayer) return { kind: "player_fell", cause: c.cause.slice(0, 120) };
    if (c.cause.startsWith(`Killed by ${ctx.tributeName},`)) return { kind: "player_kill", other: { name: c.name.slice(0, 60), district: c.district } };
  } else if (event === "hud") {
    const alive = (payload as { alive: number }).alive;
    if (ctx.lastAlive !== null && alive < ctx.lastAlive) {
      if (ctx.lastAlive > 8 && alive <= 8 && alive > 2) return { kind: "final_eight" };
      if (ctx.lastAlive > 2 && alive === 2) return { kind: "final_two" };
    }
  } else if (event === "games-over" && (payload as { won: boolean }).won) {
    return { kind: "victory" };
  }
  return null;
}

/** Same moment twice (two "final eight"s, or the same kill) is only sent once per Games. */
export function feedMomentKey(m: FeedMoment): string {
  return m.kind === "player_kill" ? `kill:${m.other?.name}` : m.kind;
}

const plain = (s: string) => s.replace(/[\u0000-\u001f\u007f<>{}]/g, "").trim();

/** The highlight text sent to the AI, built on the server from structured fields only. */
export function describeFeedMoment(m: FeedMoment, tribute: { name: string; district: number }): string {
  const you = `${tribute.name} of District ${tribute.district}`;
  const other = m.other ? `${plain(m.other.name)} of District ${m.other.district}` : "a rival";
  switch (m.kind) {
    case "player_kill":
      return `${you} just took down ${other}.`;
    case "player_fell":
      return `${you} has fallen. ${plain(m.cause ?? "")}`.trim();
    case "final_eight":
      return `${you} has made it to the final eight.`;
    case "final_two":
      return `Only two tributes remain, and one of them is ${you}.`;
    case "victory":
      return `${you} has won the Hunger Games!`;
  }
}
