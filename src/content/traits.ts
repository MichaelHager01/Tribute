/** Fixed list of background traits the AI may choose from (at most two per tribute). */
export const BACKGROUND_TRAITS = [
  { id: "hunter", name: "Hunter", keywords: ["hunt", "bow", "arrow", "deer", "game", "poach"] },
  { id: "orchard_climber", name: "Orchard Climber", keywords: ["climb", "tree", "orchard", "branch"] },
  { id: "miners_lungs", name: "Miner's Lungs", keywords: ["mine", "coal", "dust", "tunnel", "dark"] },
  { id: "herbalist", name: "Herbalist", keywords: ["herb", "plant", "heal", "medicine", "berries"] },
  { id: "swimmer", name: "Swimmer", keywords: ["swim", "river", "lake", "water", "fish"] },
  { id: "trapper", name: "Trapper", keywords: ["snare", "trap", "rabbit", "wire"] },
  { id: "fighter", name: "Fighter", keywords: ["fight", "brawl", "punch", "wrestle", "strong"] },
  { id: "storyteller", name: "Storyteller", keywords: ["story", "sing", "song", "charm", "joke", "crowd"] },
] as const;

export type TraitId = (typeof BACKGROUND_TRAITS)[number]["id"];
export const TRAIT_IDS = BACKGROUND_TRAITS.map((t) => t.id) as [TraitId, ...TraitId[]];
export const MAX_TRAITS = 2;
