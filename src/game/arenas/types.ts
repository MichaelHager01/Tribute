import type { Vec2 } from "@/game/sim";

/** Shape of one arena definition (plan section 6.3). Definitions themselves land in milestone 6. */
export type ArenaDefinition = {
  id: string;
  gamesNumber: number;
  name: string;
  kind: "canon" | "generated";
  biomes: string[];
  size: { width: number; height: number };
  seed: number;
  cornucopia: Vec2;
  waterSources: Vec2[];
  plants: { edible: string[]; poisonous: string[] };
  gameAnimals: string[];
  mutts: string[];
  hazards: string[];
  specialRules: string[];
  roster: "canon" | "generated" | "victors";
  /** Tiled JSON map for hand-built canon arenas. */
  tiledMap?: string;
};
