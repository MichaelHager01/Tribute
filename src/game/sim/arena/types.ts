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
export type ItemKind =
  | Exclude<MeleeWeapon, "none">
  | "bow"
  | "arrows"
  | "food"
  | "berries"
  | "backpack"
  | "medicine"
  | "bottle"
  | "rope"
  | "sleeping_bag"
  | "fire_starter";

/** What's inside one backpack, rolled per Games when the arena is set up. */
export type PackContents = { food: number; bottle: boolean; rope: boolean; sleepingBag: boolean; knife: boolean; medicine: number; arrows: number; fireStarter?: boolean };

/**
 * Backpack odds, like Katniss's orange pack: always 1–3 rations; usually a water bottle, often rope
 * and a sleeping bag; now and then a knife, a medicine kit, or a handful of arrows.
 */
export const PACK_ODDS = { food: [1, 3], bottle: 0.75, rope: 0.6, sleepingBag: 0.5, knife: 0.15, medicine: 0.12, arrows: 0.2, arrowCount: [3, 6], fireStarter: 0.35 } as const;

/** A fire starter lights this many campfires before it's used up. */
export const FIRE_STARTER_USES = 3;
/** Seconds to get a fire going, by fire-starting level 0–5. */
export const FIRE_LIGHT_SECONDS = [8, 6.5, 5, 3.5, 2, 1] as const;
/** Tiles from a lit campfire within which the night's cold can't reach a tribute. */
export const FIRE_WARM_RADIUS = 2.5;
/** Tiles from a lit campfire that its light reaches: anyone inside stands out and can't hide in cover. */
export const FIRE_LIGHT_RADIUS = 4;
/** How far away (tiles) a tribute standing in firelight can be seen at night (normally 5). */
export const FIRELIGHT_SIGHT = 16;
/** How far away (tiles) a campfire's glow is noticed at night, over the treetops. */
export const FIRE_GLOW_SIGHT = 40;
/** Extra HP per first-aid level when using medicine (40 at level 0, 90 at level 5). */
export const FIRST_AID_BONUS = 10;

export type Campfire = { id: number; pos: Vec2; litTick: number; ownerId: string };

/** A water bottle holds three drinks; each restores this much thirst. It's filled at water with E. */
export const BOTTLE_SIPS = 3;
export const BOTTLE_SIP_THIRST = 35;

/** Sleep: a full night's rest is 80% of the night asleep (72 s); less scales the next day's max stamina down to 50%. */
export const FULL_SLEEP_TICKS = Math.round((DAY_TICKS - DAYLIGHT_TICKS) * 0.8);
export const MIN_REST = 0.5;
/** Hits on a sleeping tribute land 1.5x harder (the hit that wakes them). */
export const SLEEP_HIT_BONUS = 1.5;
/** Can't fall asleep within 5 s of being hit by another tribute. */
export const SLEEP_HURT_LOCKOUT = 5 * TICKS_PER_SECOND;
/** Health per tick lost to the cold at night in a cold arena unless asleep in a sleeping bag (0.15/s, ~13 HP a night). */
export const COLD_DAMAGE = 0.0075;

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
 * Swimming: tributes with no swimming skill can't enter water at all. From level 1 it's slow:
 * 30% of walking speed, +15% per level above 1 (90% at level 5). No running or attacking while swimming.
 */
export const SWIM_SPEED_BASE = 0.3;
export const SWIM_SPEED_PER_LEVEL = 0.15;
/** Stamina per tick while swimming (8/s at level 1, 2.4/s at level 5); it doesn't regenerate in water. */
export const SWIM_STAMINA_DRAIN = 0.4;
export const SWIM_DRAIN_PER_LEVEL = 0.07;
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
  /** Water bottle: whether they have one and how many drinks are in it (0–BOTTLE_SIPS). */
  hasBottle: boolean;
  water: number;
  rope: boolean;
  sleepingBag: boolean;
  asleep: boolean;
  /** Ticks asleep since dusk; turned into `rest` at dawn. */
  sleptTicks: number;
  /** Today's max stamina as a fraction of maxStamina (MIN_REST–1), set at dawn from last night's sleep. */
  rest: number;
  /** Last tick another tribute hit this one. */
  hurtAt?: number;
  /** Uses left on a fire starter (0 = none). */
  fireStarter: number;
  /** Getting a fire going: ticks left of `total`, at `pos`. */
  lighting?: { left: number; total: number; pos: Vec2 };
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
    goalKind?: "loot" | "water" | "food" | "hunt" | "flee" | "wander" | "converge" | "land" | "rest" | "sleep" | "track";
    /** Decided at dusk: stays up through the night to hunt instead of sleeping. */
    nightOwl?: boolean;
    path: Vec2[];
    targetId?: string;
    repathIn: number;
    /** Who last hit this tribute, and when (for retaliation). */
    attackedBy?: string;
    attackedAt?: number;
  };
};

export type ArenaItem = { id: number; kind: ItemKind; pos: Vec2; amount: number; contents?: PackContents };

/** `overTrees`: shot from up a tree, so it flies over the canopy instead of stopping at it. */
export type Projectile = { id: number; ownerId: string; pos: Vec2; vel: Vec2; ttl: number; damage: number; overTrees?: boolean };

export type ArenaEvent =
  | { type: "cannon"; tributeId: string; name: string; district: number; cause: string; killerId?: string }
  | { type: "pickup"; tributeId: string; kind: ItemKind; amount: number }
  | { type: "warning"; text: string }
  | { type: "hit"; targetId: string; attackerId?: string; damage: number }
  | { type: "swing"; tributeId: string; angle: number }
  | { type: "message"; text: string };

/** A footprint on the ground: where, which way the tribute was moving, when, and whose. */
export type Footprint = { x: number; y: number; angle: number; tick: number; by: string };

export type ArenaState = {
  seed: number;
  tick: number;
  rngState: number;
  phase: "countdown" | "running" | "over";
  tributes: ArenaTribute[];
  items: ArenaItem[];
  projectiles: Projectile[];
  /** Lit campfires; they all burn out at dawn. */
  fires: Campfire[];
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
  /** Recent footprints, newest last; only trackers can see them (see `tracking.ts`). */
  footprints?: Footprint[];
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
  /** Drink from the water bottle. */
  drink?: boolean;
  /** Lie down to sleep (night only), or wake up. */
  sleep?: boolean;
  /** Light a campfire with the fire starter. */
  fire?: boolean;
  equip?: "melee" | "bow";
};
