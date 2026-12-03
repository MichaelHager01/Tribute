/** Skills from plan section 4.5, plus trident (District 4). Levels run 0–5. */
export const SKILLS = [
  { id: "archery", name: "Archery", combat: true },
  { id: "knives", name: "Knives", combat: true },
  { id: "spear", name: "Spear", combat: true },
  { id: "sword", name: "Sword", combat: true },
  { id: "axe", name: "Axe", combat: true },
  { id: "trident", name: "Trident", combat: true },
  { id: "hand_to_hand", name: "Hand-to-hand", combat: true },
  { id: "edible_plants", name: "Edible plants", combat: false },
  { id: "snares", name: "Snares and traps", combat: false },
  { id: "fire_starting", name: "Fire starting", combat: false },
  { id: "shelter", name: "Shelter", combat: false },
  { id: "camouflage", name: "Camouflage", combat: false },
  { id: "climbing", name: "Climbing", combat: false },
  { id: "swimming", name: "Swimming", combat: false },
  { id: "first_aid", name: "First aid", combat: false },
  { id: "knots", name: "Knots", combat: false },
  { id: "tracking", name: "Tracking", combat: false },
] as const;

export type SkillId = (typeof SKILLS)[number]["id"];
export const SKILL_IDS = SKILLS.map((s) => s.id) as [SkillId, ...SkillId[]];
export const MAX_SKILL_LEVEL = 5;

export function skillName(id: string): string {
  return SKILLS.find((s) => s.id === id)?.name ?? id;
}

export function isCombatSkill(id: string): boolean {
  return SKILLS.some((s) => s.id === id && s.combat);
}
