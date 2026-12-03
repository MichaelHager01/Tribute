import type { Rng } from "@/game/sim/rng";
import type { BiomeId } from "@/game/sim/arena/biomes";

/** The 20 arenas (plan sections 6.2 and 6.3). Full definitions arrive in milestone 6. */
export type ArenaListing = {
  id: string;
  gamesNumber: number;
  name: string;
  kind: "canon" | "generated";
  /** Only victors re-entering the Games can draw this arena. */
  victorsOnly?: boolean;
  /** Playable now; the other arenas arrive in milestone 6. */
  built?: boolean;
  /** Layout rules for built arenas; each Games lays the biome out fresh from its seed. */
  biome?: BiomeId;
};

export const ARENAS: readonly ArenaListing[] = [
  { id: "g3-ruined-city", gamesNumber: 3, name: "Ruined city", kind: "generated", built: true, biome: "city" },
  { id: "g10-capitol-arena", gamesNumber: 10, name: "Capitol Arena", kind: "canon" },
  { id: "g11-islands", gamesNumber: 11, name: "Islands", kind: "generated" },
  { id: "g17-frozen-tundra", gamesNumber: 17, name: "Frozen tundra", kind: "generated" },
  { id: "g22-swamp", gamesNumber: 22, name: "Swamp", kind: "generated", built: true, biome: "swamp" },
  { id: "g25-grassland", gamesNumber: 25, name: "Grassland", kind: "generated" },
  { id: "g31-desert", gamesNumber: 31, name: "Desert", kind: "generated", built: true, biome: "desert" },
  { id: "g36-cave-network", gamesNumber: 36, name: "Cave network", kind: "generated" },
  { id: "g40-mountain-pass", gamesNumber: 40, name: "Mountain pass", kind: "generated" },
  { id: "g43-gamemaker-maze", gamesNumber: 43, name: "Gamemaker maze", kind: "generated" },
  { id: "g47-canyon", gamesNumber: 47, name: "Canyon", kind: "generated" },
  { id: "g50-second-quell", gamesNumber: 50, name: "Second Quarter Quell", kind: "canon" },
  { id: "g56-volcanic-field", gamesNumber: 56, name: "Volcanic field", kind: "generated" },
  { id: "g61-jungle", gamesNumber: 61, name: "Jungle", kind: "generated", built: true, biome: "jungle" },
  { id: "g65-sea-cliffs", gamesNumber: 65, name: "Sea cliffs and coves", kind: "generated" },
  { id: "g68-wasteland", gamesNumber: 68, name: "Wasteland", kind: "generated" },
  { id: "g70-reservoir", gamesNumber: 70, name: "Reservoir and dam", kind: "canon" },
  { id: "g72-pine-forest", gamesNumber: 72, name: "Pine forest", kind: "generated", built: true, biome: "pine" },
  { id: "g74-forest", gamesNumber: 74, name: "Forest and lake", kind: "canon", built: true, biome: "forest" },
  { id: "g75-clock", gamesNumber: 75, name: "Third Quarter Quell", kind: "canon", victorsOnly: true },
];

/** Arenas a brand-new tribute can draw: never the victors-only 75th, and only built arenas. */
export function arenasForNewTribute(): ArenaListing[] {
  return ARENAS.filter((a) => !a.victorsOnly && a.built);
}

/**
 * Draws the arena for a new Games with equal odds from every built arena. The victors-only 75th
 * is only for victors re-entering the Games, and the player's last arena is never repeated back
 * to back (unless it is the only one left).
 */
export function drawArena(rng: Rng, opts: { lastArenaId?: string | null; victor?: boolean } = {}, list: readonly ArenaListing[] = ARENAS): ArenaListing {
  const open = list.filter((a) => a.built && (opts.victor || !a.victorsOnly));
  const fresh = open.filter((a) => a.id !== opts.lastArenaId);
  return rng.pick(fresh.length > 0 ? fresh : open);
}

export function arenaForGames(gamesNumber: number): ArenaListing {
  return ARENAS.find((a) => a.gamesNumber === gamesNumber && a.built) ?? DEFAULT_ARENA;
}

export const DEFAULT_ARENA = ARENAS.find((a) => a.id === "g74-forest")!;

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  const suffix = { 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th";
  return `${n}${suffix}`;
}
