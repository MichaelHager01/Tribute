import type { SkillId } from "./skills";

export type District = {
  number: number;
  industry: string;
  /** One-line flavour shown on the district declaration screen. */
  blurb: string;
  career: boolean;
  /** Skills this district leans toward, with relative weights for the starting-skill roll. */
  skillProfile: Partial<Record<SkillId, number>>;
};

export const DISTRICTS: readonly District[] = [
  { number: 1, industry: "Luxury", blurb: "Jewels and finery for the Capitol. Its tributes train for years.", career: true, skillProfile: { sword: 4, knives: 2, spear: 2, hand_to_hand: 2, archery: 1 } },
  { number: 2, industry: "Masonry, weapons, Peacekeepers", blurb: "Quarries and the Capitol's loyal Peacekeepers.", career: true, skillProfile: { spear: 4, knives: 4, sword: 2, hand_to_hand: 3 } },
  { number: 3, industry: "Technology", blurb: "Factories of wire, circuits, and clever hands.", career: false, skillProfile: { snares: 4, knots: 2, first_aid: 1, shelter: 1 } },
  { number: 4, industry: "Fishing", blurb: "Nets, boats, and the open sea.", career: true, skillProfile: { swimming: 4, knots: 3, trident: 3, spear: 1 } },
  { number: 5, industry: "Power", blurb: "Dams and power plants that light the Capitol.", career: false, skillProfile: { tracking: 3, snares: 2, first_aid: 2, swimming: 1 } },
  { number: 6, industry: "Transportation", blurb: "Trains, hovercraft, and the roads between.", career: false, skillProfile: { tracking: 3, shelter: 2, first_aid: 2, hand_to_hand: 1 } },
  { number: 7, industry: "Lumber", blurb: "Endless forests and the ring of axes.", career: false, skillProfile: { axe: 4, climbing: 4, shelter: 2, fire_starting: 1 } },
  { number: 8, industry: "Textiles", blurb: "Mills that weave cloth for all of Panem.", career: false, skillProfile: { camouflage: 4, knots: 2, first_aid: 1, shelter: 1 } },
  { number: 9, industry: "Grain", blurb: "Golden fields of wheat to the horizon.", career: false, skillProfile: { edible_plants: 4, shelter: 2, fire_starting: 2, snares: 1 } },
  { number: 10, industry: "Livestock", blurb: "Ranches and herds, long days and hard work.", career: false, skillProfile: { tracking: 3, snares: 3, hand_to_hand: 2, first_aid: 2, knives: 1 } },
  { number: 11, industry: "Agriculture", blurb: "Orchards and fields under the watchtowers.", career: false, skillProfile: { edible_plants: 4, climbing: 4, first_aid: 1, snares: 1 } },
  { number: 12, industry: "Coal mining", blurb: "The Seam, the mines, and the woods beyond the fence.", career: false, skillProfile: { snares: 3, edible_plants: 3, archery: 2, fire_starting: 2, tracking: 1 } },
];

export const STARTING_DISTRICTS = [10, 11, 12] as const;

export function getDistrict(number: number): District {
  const district = DISTRICTS.find((d) => d.number === number);
  if (!district) throw new Error(`Unknown district ${number}`);
  return district;
}
