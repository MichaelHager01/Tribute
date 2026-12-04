export type BiomeId = "forest" | "pine" | "desert" | "swamp" | "jungle" | "city";

type Range = readonly [number, number];

/**
 * Layout rules for one kind of arena. The generator places every feature from these and the
 * Games seed, so the same biome makes a different map each Games. Tiles keep their meaning in
 * every biome (Tree blocks movement and sight, Wheat and TallGrass are hiding cover); only the
 * look and the labels change.
 */
export type BiomeRules = {
  trees: { mode: "noise"; inner: number; outer: number; passes: number } | { mode: "blocks"; block: number; street: number; rubble: number };
  /** The first lake is the labeled one; the rest are smaller pools. */
  lake: { rx: Range; ry: Range; pools: Range; poolSize: Range };
  stream: boolean;
  field: { rx: Range; ry: Range };
  coverPatches: Range;
  /** Its Tree tiles are real trees a tribute can climb (not cacti or buildings). */
  climbable: boolean;
  labels: { forest: string; lake: string; stream: string; field: string; cave: string };
  /** Nights get cold here: anyone not asleep in a sleeping bag slowly loses health. */
  coldNights: boolean;
};

export const BIOMES: Record<BiomeId, BiomeRules> = {
  forest: {
    trees: { mode: "noise", inner: 0.25, outer: 0.48, passes: 2 },
    lake: { rx: [9, 12], ry: [6, 8], pools: [0, 1], poolSize: [2, 3] },
    stream: true,
    field: { rx: [10, 13], ry: [7, 9] },
    coverPatches: [7, 10],
    climbable: true,
    labels: { forest: "Forest", lake: "Lake", stream: "Stream", field: "Grain field", cave: "Cave" },
    coldNights: true,
  },
  pine: {
    trees: { mode: "noise", inner: 0.22, outer: 0.46, passes: 2 },
    lake: { rx: [8, 11], ry: [5, 7], pools: [1, 2], poolSize: [2, 3] },
    stream: true,
    field: { rx: [8, 11], ry: [6, 8] },
    coverPatches: [6, 9],
    climbable: true,
    labels: { forest: "Pine forest", lake: "Frozen lake", stream: "Creek", field: "Juniper scrub", cave: "Ice cave" },
    coldNights: true,
  },
  desert: {
    trees: { mode: "noise", inner: 0.03, outer: 0.09, passes: 0 },
    lake: { rx: [4, 6], ry: [3, 4], pools: [0, 0], poolSize: [2, 2] },
    stream: false,
    field: { rx: [8, 11], ry: [6, 8] },
    coverPatches: [5, 8],
    climbable: false,
    labels: { forest: "Cactus flats", lake: "Oasis", stream: "", field: "Dry scrub", cave: "Sandstone cave" },
    coldNights: true,
  },
  swamp: {
    trees: { mode: "noise", inner: 0.2, outer: 0.42, passes: 2 },
    lake: { rx: [7, 10], ry: [5, 7], pools: [3, 5], poolSize: [2, 4] },
    stream: true,
    field: { rx: [9, 12], ry: [6, 8] },
    coverPatches: [9, 13],
    climbable: true,
    labels: { forest: "Cypress grove", lake: "Black pond", stream: "Bayou", field: "Reed beds", cave: "Sunken cave" },
    coldNights: false,
  },
  jungle: {
    trees: { mode: "noise", inner: 0.3, outer: 0.51, passes: 2 },
    lake: { rx: [8, 11], ry: [5, 7], pools: [0, 1], poolSize: [2, 3] },
    stream: true,
    field: { rx: [8, 11], ry: [6, 8] },
    coverPatches: [10, 14],
    climbable: true,
    labels: { forest: "Jungle", lake: "Lagoon", stream: "River", field: "Fern beds", cave: "Temple cave" },
    coldNights: false,
  },
  city: {
    trees: { mode: "blocks", block: 9, street: 3, rubble: 0.18 },
    lake: { rx: [6, 9], ry: [5, 6], pools: [0, 1], poolSize: [2, 3] },
    stream: true,
    field: { rx: [8, 11], ry: [6, 8] },
    coverPatches: [6, 9],
    climbable: false,
    labels: { forest: "Ruins", lake: "Flooded crater", stream: "Canal", field: "Overgrown lot", cave: "Subway tunnel" },
    coldNights: false,
  },
};
