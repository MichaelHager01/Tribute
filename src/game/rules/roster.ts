import { APPEARANCE_OPTIONS, type Appearance, type Gender } from "@/content/appearance";
import { Rng } from "@/game/sim/rng";
import { getDistrict } from "@/content/districts";
import { rollStartingSkills, type SkillLevels } from "./starting-skills";
import { trainNpc } from "./training";

export type Personality = "career" | "loner" | "survivalist" | "opportunist";

const FIRST_NAMES: Record<Gender, readonly string[]> = {
  female: ["Ada", "Briar", "Calla", "Delphine", "Ember", "Fennel", "Greta", "Hazel", "Iris", "Juniper", "Kestrel", "Linnea", "Maren", "Nell", "Orla", "Pippa", "Quill", "Rowan", "Sorrel", "Tansy", "Wilda", "Wynne", "Yarrow", "Zinnia"],
  male: ["Ansel", "Bram", "Corin", "Dax", "Ezra", "Flint", "Garrick", "Hollis", "Ivo", "Jory", "Kade", "Lark", "Milo", "Nash", "Oren", "Pike", "Ronan", "Silas", "Tobin", "Uriel", "Vaughn", "Wells", "Yorick", "Zev"],
};

export type RosterTribute = {
  id: string;
  name: string;
  district: number;
  gender: Gender;
  age: number;
  appearance: Appearance;
  /** Starting skills rolled from the district profile. */
  skills: SkillLevels;
  /** Skills after spending their 12 training hours. */
  trainedSkills: Record<string, number>;
  personality: Personality;
};

export function randomAppearance(rng: Rng): Appearance {
  const pick = <K extends keyof typeof APPEARANCE_OPTIONS>(key: K) =>
    rng.pick(APPEARANCE_OPTIONS[key]) as Appearance[K];
  return {
    bodyType: pick("bodyType"),
    build: pick("build"),
    height: pick("height"),
    face: pick("face"),
    hairStyle: pick("hairStyle"),
    skinTone: pick("skinTone"),
    hairColor: pick("hairColor"),
    eyeColor: pick("eyeColor"),
    outfitColor: pick("outfitColor"),
  };
}

/**
 * The 23 computer-controlled tributes for a Games: one boy and one girl per district, minus the
 * player's slot. Deterministic from the Games seed, so it never needs to be stored.
 */
export function generateRoster(gamesSeed: number, player: { district: number; gender: Gender }): RosterTribute[] {
  const rng = new Rng(gamesSeed ^ 0x5eed);
  const used = new Set<string>();
  const roster: RosterTribute[] = [];
  for (let district = 1; district <= 12; district++) {
    for (const gender of ["female", "male"] as const) {
      if (district === player.district && gender === player.gender) continue;
      let name = rng.pick(FIRST_NAMES[gender]);
      while (used.has(name)) name = rng.pick(FIRST_NAMES[gender]);
      used.add(name);
      const career = getDistrict(district).career;
      const skills = rollStartingSkills(district, rng.int(0, 0x7fffffff));
      roster.push({
        id: `d${district}-${gender}`,
        name,
        district,
        gender,
        age: rng.int(12, 18),
        appearance: randomAppearance(rng),
        skills,
        trainedSkills: trainNpc(skills, rng.int(0, 0x7fffffff), career),
        personality: career ? "career" : rng.pick(["loner", "survivalist", "opportunist"] as const),
      });
    }
  }
  return roster;
}

export const ROSTER_NAMES = FIRST_NAMES;
