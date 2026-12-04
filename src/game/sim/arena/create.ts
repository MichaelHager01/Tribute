import type { SkillId } from "@/content/skills";
import { getTrait } from "@/content/traits";
import { Rng } from "../rng";
import type { Vec2 } from "../state";
import { type ArenaMap, walkableAt } from "./map";
import { type ArenaItem, type ArenaState, type ArenaTribute, FIRE_STARTER_USES, GONG_REACTION_TICKS, type ItemKind, PACK_ODDS, type PackContents, type Personality } from "./types";

export type Entrant = {
  id: string;
  name: string;
  district: number;
  isPlayer: boolean;
  age: number;
  build: "slight" | "average" | "sturdy";
  skills: Partial<Record<SkillId, number>>;
  traits?: readonly string[];
  personality?: Personality;
  /** Allied with the player (alliances made in the Training Center). */
  allied?: boolean;
};

const CAREER_DISTRICTS = new Set([1, 2, 4]);

/** Arena stats from build, age, skills, and traits. Trait skill bonuses are +1 each, capped at 5. */
export function arenaStats(e: Entrant) {
  const skills: Partial<Record<SkillId, number>> = { ...e.skills };
  let staminaBonus = 0;
  for (const id of e.traits ?? []) {
    const effect = getTrait(id)?.effect;
    if (effect?.skill) skills[effect.skill] = Math.min(5, (skills[effect.skill] ?? 0) + 1);
    if (effect?.stamina) staminaBonus += effect.stamina;
  }
  const speed = 0.16 * (e.build === "slight" ? 1.1 : e.build === "sturdy" ? 0.92 : 1);
  const strength = 1 + (e.build === "sturdy" ? 0.15 : e.build === "slight" ? -0.1 : 0) + (e.age <= 14 ? -0.15 : 0);
  return { skills, speed, strength, maxStamina: Math.round(100 * (1 + Math.min(staminaBonus, 0.2))) };
}

function spot(map: ArenaMap, rng: Rng, center: Vec2, minR: number, maxR: number): Vec2 {
  for (let i = 0; i < 200; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(minR, maxR);
    const p = { x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r };
    if (walkableAt(map, p.x, p.y)) return { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 };
  }
  return { x: center.x, y: center.y + 3 };
}

export function rollPack(rng: Rng): PackContents {
  return {
    food: rng.int(PACK_ODDS.food[0], PACK_ODDS.food[1]),
    bottle: rng.chance(PACK_ODDS.bottle),
    rope: rng.chance(PACK_ODDS.rope),
    sleepingBag: rng.chance(PACK_ODDS.sleepingBag),
    knife: rng.chance(PACK_ODDS.knife),
    medicine: rng.chance(PACK_ODDS.medicine) ? 1 : 0,
    arrows: rng.chance(PACK_ODDS.arrows) ? rng.int(PACK_ODDS.arrowCount[0], PACK_ODDS.arrowCount[1]) : 0,
    fireStarter: rng.chance(PACK_ODDS.fireStarter),
  };
}

export function createArena(map: ArenaMap, seed: number, entrants: Entrant[], opts: { fast?: boolean } = {}): ArenaState {
  const rng = new Rng(seed);
  // Shuffle launch plates so nobody, the player included, always stands beside the same tributes.
  const plateOrder = map.plates.map((_, i) => i);
  for (let i = plateOrder.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [plateOrder[i], plateOrder[j]] = [plateOrder[j], plateOrder[i]];
  }
  const tributes: ArenaTribute[] = entrants.map((e, i) => {
    const stats = arenaStats(e);
    const plate = map.plates[plateOrder[i % plateOrder.length] % map.plates.length];
    const rolled: Personality = CAREER_DISTRICTS.has(e.district) ? "career" : rng.pick(["loner", "survivalist", "opportunist"] as const);
    const personality = e.personality ?? rolled;
    return {
      id: e.id,
      name: e.name,
      district: e.district,
      isPlayer: e.isPlayer,
      alive: true,
      pos: { ...plate },
      angle: Math.atan2(map.center.y - plate.y, map.center.x - plate.x),
      moving: false,
      sprinting: false,
      hp: 100,
      maxHp: 100,
      hunger: 100,
      thirst: 100,
      stamina: stats.maxStamina,
      maxStamina: stats.maxStamina,
      melee: "none",
      hasBow: false,
      arrows: 0,
      food: 0,
      medicine: 0,
      hasBottle: false,
      water: 0,
      rope: false,
      sleepingBag: false,
      asleep: false,
      sleptTicks: 0,
      rest: 1,
      fireStarter: 0,
      equipped: "melee",
      skills: stats.skills,
      speed: stats.speed,
      strength: stats.strength,
      cooldown: 0,
      kills: 0,
      plateWarnings: 0,
      hurtTicks: 0,
      heading: Math.atan2(map.center.y - plate.y, map.center.x - plate.x),
      ai: { personality, thinkIn: rng.int(GONG_REACTION_TICKS[0], GONG_REACTION_TICKS[1]), path: [], repathIn: 0 },
      allied: !!e.allied,
    };
  });

  const items: ArenaItem[] = [];
  let nextId = 1;
  // Pack contents come from their own stream so they never shift where everything else lands.
  const packRng = new Rng((seed ^ 0x5eed_ba9) >>> 0);
  const add = (kind: ItemKind, pos: Vec2, amount = 1) =>
    items.push({ id: nextId++, kind, pos, amount, ...(kind === "backpack" ? { contents: rollPack(packRng) } : {}) });
  const mouth = { x: map.center.x, y: map.center.y + 2 };

  // The best weapons and packs sit at the mouth of the Cornucopia; items get worse farther out.
  for (const kind of ["sword", "axe", "spear", "trident", "bow", "bow"] as const) add(kind, spot(map, rng, mouth, 0, 2.2));
  add("arrows", spot(map, rng, mouth, 0, 2.2), 10);
  add("arrows", spot(map, rng, mouth, 0, 2.2), 8);
  for (let i = 0; i < 3; i++) add("backpack", spot(map, rng, mouth, 0.5, 2.5));
  for (const kind of ["knife", "knife", "knife", "spear", "sword"] as const) add(kind, spot(map, rng, map.center, 3.5, 6.5));
  for (let i = 0; i < 5; i++) add("backpack", spot(map, rng, map.center, 3.5, 6.5));
  add("arrows", spot(map, rng, map.center, 3.5, 6.5), 5);
  for (let i = 0; i < 6; i++) add("food", spot(map, rng, map.center, 8, 12), 1);
  for (let i = 0; i < 3; i++) add("knife", spot(map, rng, map.center, 8, 12));
  for (let i = 0; i < 2; i++) add("backpack", spot(map, rng, map.center, 8, 12));

  // Medicine kits: one or two deep in the horn, the rest scattered around its mouth.
  const horn = map.rooms.find((r) => r.kind === "cornucopia");
  const hornFloor: Vec2[] = [];
  if (horn) for (let i = 0; i < map.spaces.length; i++) if (map.spaces[i] === horn.space) hornFloor.push({ x: (i % map.width) + 0.5, y: Math.floor(i / map.width) + 0.5 });
  const inside = hornFloor.length > 0 ? rng.int(1, 2) : 0;
  for (let i = 0; i < inside; i++) add("medicine", hornFloor.splice(rng.int(0, hornFloor.length - 1), 1)[0]);
  for (let i = inside; i < 4; i++) add("medicine", spot(map, rng, map.center, 2.5, 6));

  // Two fire starters at the mouth of the horn (placed from the pack stream so nothing else moves).
  for (let i = 0; i < 2; i++) add("fire_starter", spot(map, packRng, mouth, 1, 3), FIRE_STARTER_USES);

  // Berries and the odd ration scattered through the woods.
  for (let i = 0; i < 55; i++) add("berries", spot(map, rng, map.center, 15, 48), 1);
  for (let i = 0; i < 8; i++) add("food", spot(map, rng, map.center, 16, 46), 1);

  return {
    seed,
    tick: 0,
    rngState: rng.getState(),
    phase: "countdown",
    tributes,
    items,
    projectiles: [],
    fires: [],
    nextId,
    events: [],
    safeRadius: Infinity,
    footprints: [],
    ...(opts.fast ? { fast: true } : {}),
  };
}
