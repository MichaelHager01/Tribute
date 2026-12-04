import type { SkillId } from "@/content/skills";
import type { Vec2 } from "../state";

export const TICKS_PER_SECOND = 20;
/** One in-game day is about 4 real minutes: 2.5 of day, 1.5 of night (plan 5.1). */
export const DAY_TICKS = 4 * 60 * TICKS_PER_SECOND;
export const DAYLIGHT_TICKS = 2.5 * 60 * TICKS_PER_SECOND;
export const COUNTDOWN_TICKS = 10 * TICKS_PER_SECOND;
/** After this the computer tributes converge on the Cornucopia. */
export const CONVERGE_TICK = 15 * 60 * TICKS_PER_SECOND;
/** From here the Gamemakers close the arena in, so every Games ends well inside 30 minutes. */
export const CLOSE_IN_TICK = 19 * 60 * TICKS_PER_SECOND;
export const CLOSE_IN_DURATION = 7 * 60 * TICKS_PER_SECOND;

export type MeleeWeapon = "none" | "knife" | "spear" | "sword" | "axe" | "trident";
export type ItemKind = Exclude<MeleeWeapon, "none"> | "bow" | "arrows" | "food" | "berries" | "backpack" | "medicine";

/** HP one medicine kit (or a sponsor's medicine) restores. */
export const MEDICINE_HEAL = 40;

export const MELEE: Record<MeleeWeapon, { damage: number; reach: number; cooldown: number; skill: SkillId; rank: number }> = {
  none: { damage: 6, reach: 0.95, cooldown: 12, skill: "hand_to_hand", rank: 0 },
  knife: { damage: 12, reach: 1.05, cooldown: 10, skill: "knives", rank: 1 },
  trident: { damage: 17, reach: 1.5, cooldown: 16, skill: "trident", rank: 3 },
  spear: { damage: 16, reach: 1.6, cooldown: 16, skill: "spear", rank: 3 },
  sword: { damage: 20, reach: 1.25, cooldown: 14, skill: "sword", rank: 4 },
  axe: { damage: 22, reach: 1.15, cooldown: 18, skill: "axe", rank: 4 },
};

/** Running (hold Shift): faster, drains stamina, and a running tribute can't attack. */
export const RUN_SPEED = 1.6;
/** Stamina per tick while running (12/s): about 8 seconds from full. */
export const RUN_STAMINA_DRAIN = 0.6;
/** Stamina per tick when not running (5/s): about 20 seconds to refill. */
export const STAMINA_REGEN = 0.25;
/** Stamina needed to start running again after running dry. */
export const RUN_MIN_STAMINA = 15;
/**
 * Swimming: water is passable for everyone but slow. Speed is 35% of walking at swimming 0,
 * +12% per level (95% at level 5). No running or attacking while swimming.
 */
export const SWIM_SPEED_BASE = 0.35;
export const SWIM_SPEED_PER_LEVEL = 0.12;
/** Stamina per tick while swimming (8/s at swimming 0, 2/s at level 5); it doesn't regenerate in water. */
export const SWIM_STAMINA_DRAIN = 0.4;
export const SWIM_DRAIN_PER_LEVEL = 0.06;
/** Health per tick lost while in water with no stamina left (6/s): drowning. */
export const DROWN_DAMAGE = 0.3;
/** Computer tributes in the water head for land once stamina drops below this. */
export const SWIM_TURN_BACK_STAMINA = 45;
/** Computer tributes only plan a route through water when they have this much stamina. */
export const SWIM_PLAN_STAMINA = 80;
/** Computer tributes take 0.5–1.5 s to react to the gong, like real tributes stepping off their plates. */
export const GONG_REACTION_TICKS = [10, 30] as const;
/** How long a tribute holds a grudge against whoever last hit them. */
export const RETALIATE_TICKS = 8 * 20;

export const BOW = { damage: 24, speed: 0.75, ttl: 26, baseCooldown: 24, baseSpread: 0.26 } as const;

/** Climbing a tree, sitting at the top, or coming down. `base` is the ground spot beside the trunk. */
export type TreeClimb = { x: number; y: number; phase: "up" | "top" | "down"; left: number; total: number; base: Vec2; fallAt?: number; until?: number };

export type Personality = "career" | "loner" | "survivalist" | "opportunist";

export type ArenaTribute = {
  id: string;
  name: string;
  district: number;
  isPlayer: boolean;
  alive: boolean;
  pos: Vec2;
  /** Facing / aim angle in radians. */
  angle: number;
  /** Direction of the last actual movement (the player's aim can point elsewhere). */
  heading: number;
  moving: boolean;
  sprinting: boolean;
  hp: number;
  maxHp: number;
  hunger: number;
  thirst: number;
  stamina: number;
  maxStamina: number;
  melee: MeleeWeapon;
  hasBow: boolean;
  arrows: number;
  food: number;
  /** Medicine kits carried. */
  medicine: number;
  /** Up (or on the way up or down) a tree. */
  tree?: TreeClimb;
  equipped: "melee" | "bow";
  skills: Partial<Record<SkillId, number>>;
  speed: number;
  strength: number;
  cooldown: number;
  kills: number;
  plateWarnings: number;
  hurtTicks: number;
  /** In an alliance with the player; ends when three or fewer tributes are left. */
  allied: boolean;
  placement?: number;
  causeOfDeath?: string;
  killedBy?: string;
  diedTick?: number;
  ai: {
    personality: Personality;
    thinkIn: number;
    goal?: Vec2;
    goalKind?: "loot" | "water" | "food" | "hunt" | "flee" | "wander" | "converge" | "land" | "rest";
    path: Vec2[];
    targetId?: string;
    repathIn: number;
    /** Who last hit this tribute, and when (for retaliation). */
    attackedBy?: string;
    attackedAt?: number;
  };
};

export type ArenaItem = { id: number; kind: ItemKind; pos: Vec2; amount: number };

/** `overTrees`: shot from up a tree, so it flies over the canopy instead of stopping at it. */
export type Projectile = { id: number; ownerId: string; pos: Vec2; vel: Vec2; ttl: number; damage: number; overTrees?: boolean };

export type ArenaEvent =
  | { type: "cannon"; tributeId: string; name: string; district: number; cause: string; killerId?: string }
  | { type: "pickup"; tributeId: string; kind: ItemKind; amount: number }
  | { type: "warning"; text: string }
  | { type: "hit"; targetId: string; attackerId?: string; damage: number }
  | { type: "swing"; tributeId: string; angle: number }
  | { type: "message"; text: string };

export type ArenaState = {
  seed: number;
  tick: number;
  rngState: number;
  phase: "countdown" | "running" | "over";
  tributes: ArenaTribute[];
  items: ArenaItem[];
  projectiles: Projectile[];
  nextId: number;
  events: ArenaEvent[];
  winnerId?: string;
  /** Radius of the safe area once the Gamemakers close in (tiles); Infinity before that. */
  safeRadius: number;
  /** Dev-only: computer tributes stay passive and fall one per second, to test the victory path. */
  fast?: boolean;
  /** Mentor Games: the mentee is spared by fast Games, like the player would be. */
  spareId?: string;
  /** Mentor advice per tribute ("hide", "hunt", "water", "avoid_cornucopia"). */
  directives?: Record<string, "hide" | "hunt" | "water" | "avoid_cornucopia">;
};

export type PlayerInput = {
  move?: Vec2;
  sprint?: boolean;
  /** Aim angle in radians. */
  aim?: number;
  attack?: boolean;
  interact?: boolean;
  eat?: boolean;
  /** Use a medicine kit. */
  heal?: boolean;
  /** Climb the tree within reach, or climb down. */
  climb?: boolean;
  equip?: "melee" | "bow";
};
