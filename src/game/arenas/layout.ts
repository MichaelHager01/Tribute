import { arenaForGames } from "@/content/arenas";
import { type ArenaMap, generateArena } from "@/game/sim/arena";
import { seedFromString } from "@/game/sim/rng";

/** Layout seed for a Games, kept apart from the sim's own random stream. */
export function layoutSeed(gamesSeed: number): number {
  return seedFromString(`arena-layout:${gamesSeed}`);
}

/**
 * The arena map for a Games, rebuilt from its Games number and stored seed, so the same
 * Games always replays on the same map and every new Games gets a fresh one.
 */
export function arenaMapFor(gamesNumber: number, gamesSeed: number): ArenaMap {
  const arena = arenaForGames(gamesNumber);
  return generateArena({ id: arena.id, gamesNumber: arena.gamesNumber, biome: arena.biome ?? "forest" }, layoutSeed(gamesSeed));
}
