import { z } from "zod";

/** Option lists for the tribute creator. Every value the server accepts is listed here. */
export const APPEARANCE_OPTIONS = {
  bodyType: ["a", "b"],
  build: ["slight", "average", "sturdy"],
  height: ["short", "average", "tall"],
  face: ["round", "oval", "square", "angular"],
  hairStyle: ["short", "buzz", "messy", "curly", "ponytail", "braid", "long", "bun"],
  skinTone: ["#f6d7c0", "#eac0a0", "#d9a37e", "#c18660", "#a26a45", "#80502f", "#5f3a22", "#432717"],
  hairColor: ["#1c1714", "#3b2a20", "#5e3b23", "#8a5a2e", "#b5803f", "#d9b56a", "#e8d9b0", "#9b3b22", "#c75b2b", "#7c7c84"],
  eyeColor: ["#3a2618", "#6b4423", "#3d6b8f", "#4f7d4a", "#7a7f86", "#8a6d2f", "#2b2b36"],
  outfitColor: ["#6d7a8c", "#8c5a4a", "#5b7355", "#c9b99a", "#4b5a75", "#7f6a8f", "#a5643f", "#e2ddd0"],
} as const;

export const APPEARANCE_LABELS: Record<keyof typeof APPEARANCE_OPTIONS, string> = {
  bodyType: "Body type",
  build: "Build",
  height: "Height",
  face: "Face",
  hairStyle: "Hair style",
  skinTone: "Skin",
  hairColor: "Hair color",
  eyeColor: "Eyes",
  outfitColor: "Reaping clothes",
};

const enumOf = <T extends readonly [string, ...string[]]>(values: T) => z.enum(values);

export const appearanceSchema = z.object({
  bodyType: enumOf(APPEARANCE_OPTIONS.bodyType),
  build: enumOf(APPEARANCE_OPTIONS.build),
  height: enumOf(APPEARANCE_OPTIONS.height),
  face: enumOf(APPEARANCE_OPTIONS.face),
  hairStyle: enumOf(APPEARANCE_OPTIONS.hairStyle),
  skinTone: enumOf(APPEARANCE_OPTIONS.skinTone),
  hairColor: enumOf(APPEARANCE_OPTIONS.hairColor),
  eyeColor: enumOf(APPEARANCE_OPTIONS.eyeColor),
  outfitColor: enumOf(APPEARANCE_OPTIONS.outfitColor),
});

export type Appearance = z.infer<typeof appearanceSchema>;

export const DEFAULT_APPEARANCE: Appearance = {
  bodyType: "a",
  build: "average",
  height: "average",
  face: "oval",
  hairStyle: "messy",
  skinTone: APPEARANCE_OPTIONS.skinTone[2],
  hairColor: APPEARANCE_OPTIONS.hairColor[1],
  eyeColor: APPEARANCE_OPTIONS.eyeColor[2],
  outfitColor: APPEARANCE_OPTIONS.outfitColor[0],
};

export const GENDERS = ["female", "male"] as const;
export type Gender = (typeof GENDERS)[number];

/** Matching outfit every tribute wears in the Training Center. */
export const TRAINING_UNIFORM = { shirt: "#2b2d36", trim: "#8e2b2b", pants: "#1d1e24" } as const;
