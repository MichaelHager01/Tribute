export type District = {
  number: number;
  industry: string;
  startingTrait: string;
};

export const DISTRICTS: readonly District[] = [
  { number: 1, industry: "Luxury", startingTrait: "Career: +1 sword, +fame" },
  { number: 2, industry: "Masonry, weapons, Peacekeepers", startingTrait: "Career: +1 spear or knives" },
  { number: 3, industry: "Technology", startingTrait: "+1 traps" },
  { number: 4, industry: "Fishing", startingTrait: "Career: +1 swimming, +1 knots" },
  { number: 5, industry: "Power", startingTrait: "+1 wits" },
  { number: 6, industry: "Transportation", startingTrait: "+1 navigation" },
  { number: 7, industry: "Lumber", startingTrait: "+1 axe, +1 climbing" },
  { number: 8, industry: "Textiles", startingTrait: "+1 camouflage" },
  { number: 9, industry: "Grain", startingTrait: "+1 edible plants" },
  { number: 10, industry: "Livestock", startingTrait: "+1 endurance" },
  { number: 11, industry: "Agriculture", startingTrait: "+1 edible plants, +1 climbing" },
  { number: 12, industry: "Coal mining", startingTrait: "+1 endurance, better dark vision" },
];

export const STARTING_DISTRICTS = [10, 11, 12] as const;
