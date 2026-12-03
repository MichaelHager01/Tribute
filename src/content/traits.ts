import type { SkillId } from "./skills";

export type TraitEffect = {
  /** +1 effective level in the arena (never stored on the tribute's trained skills). */
  skill?: SkillId;
  /** Multiplier bonus to max stamina, e.g. 0.1 = +10%. */
  stamina?: number;
  /** Flat bonus to starting popularity after the interview. */
  popularity?: number;
};

/** Fixed list of background traits the AI may choose from (at most two per tribute). */
export const BACKGROUND_TRAITS = [
  { id: "hunter", name: "Hunter", description: "+1 archery in the arena", effect: { skill: "archery" }, keywords: ["hunt", "bow", "arrow", "deer", "game", "poach"] },
  { id: "orchard_climber", name: "Orchard Climber", description: "+1 climbing in the arena", effect: { skill: "climbing" }, keywords: ["climb", "tree", "orchard", "branch"] },
  { id: "miners_lungs", name: "Miner's Lungs", description: "+10% stamina", effect: { stamina: 0.1 }, keywords: ["mine", "coal", "dust", "tunnel", "dark"] },
  { id: "herbalist", name: "Herbalist", description: "+1 edible plants in the arena", effect: { skill: "edible_plants" }, keywords: ["herb", "plant", "heal", "medicine", "berries"] },
  { id: "swimmer", name: "Swimmer", description: "+1 swimming in the arena", effect: { skill: "swimming" }, keywords: ["swim", "river", "lake", "water", "fish"] },
  { id: "trapper", name: "Trapper", description: "+1 snares in the arena", effect: { skill: "snares" }, keywords: ["snare", "trap", "rabbit", "wire"] },
  { id: "fighter", name: "Fighter", description: "+1 hand-to-hand in the arena", effect: { skill: "hand_to_hand" }, keywords: ["fight", "brawl", "punch", "wrestle", "strong"] },
  { id: "storyteller", name: "Storyteller", description: "+5 starting popularity", effect: { popularity: 5 }, keywords: ["story", "sing", "song", "charm", "joke", "crowd"] },
] as const satisfies readonly { id: string; name: string; description: string; effect: TraitEffect; keywords: readonly string[] }[];

export type TraitId = (typeof BACKGROUND_TRAITS)[number]["id"];
export const TRAIT_IDS = BACKGROUND_TRAITS.map((t) => t.id) as [TraitId, ...TraitId[]];
export const MAX_TRAITS = 2;

export function getTrait(id: string): { id: TraitId; name: string; description: string; effect: TraitEffect } | undefined {
  return BACKGROUND_TRAITS.find((t) => t.id === id);
}

/** Server-side cap: known trait IDs only, no duplicates, at most MAX_TRAITS. */
export function clampTraits(ids: readonly unknown[]): TraitId[] {
  const out: TraitId[] = [];
  for (const id of ids) {
    if (typeof id === "string" && (TRAIT_IDS as readonly string[]).includes(id) && !out.includes(id as TraitId)) out.push(id as TraitId);
    if (out.length === MAX_TRAITS) break;
  }
  return out;
}
