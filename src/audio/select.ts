import type { TrackId } from "./tracks";

/** The track for each tribute phase on the run screen. Unknown phases keep whatever is playing. */
const PHASE_TRACKS: Record<string, TrackId> = {
  district: "creation",
  creation: "creation",
  backstory: "creation",
  reaping: "reaping",
  train: "train",
  training: "training",
  private_session: "training",
  interview: "interview",
  games: "arena",
};

export function phaseTrack(phase: string): TrackId | null {
  return PHASE_TRACKS[phase] ?? null;
}

/** The Bloodbath music runs this long after the gong, then the arena settles unless there's a fight. */
export const BLOODBATH_SECONDS = 60;

export type ArenaMusicState = { phase: "countdown" | "running" | "over"; sinceGong: number; combat: boolean; hp: number };

export function arenaTrack(state: ArenaMusicState | null, result: { won: boolean } | null): TrackId {
  if (result) return result.won ? "victory" : "death";
  if (!state) return "arena";
  if (state.hp <= 0) return "death";
  if (state.phase === "running" && (state.sinceGong < BLOODBATH_SECONDS || state.combat)) return "bloodbath";
  return "arena";
}
