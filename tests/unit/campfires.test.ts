import { describe, expect, it } from "vitest";
import { arenaMapFor } from "@/game/arenas/layout";
import { generateRoster } from "@/game/rules/roster";
import {
  type ArenaMap,
  type ArenaState,
  type BiomeId,
  COLD_DAMAGE,
  COUNTDOWN_TICKS,
  createArena,
  DAY_TICKS,
  DAYLIGHT_TICKS,
  type Entrant,
  FIRE_GLOW_SIGHT,
  FIRE_LIGHT_RADIUS,
  FIRE_STARTER_USES,
  FIRE_WARM_RADIUS,
  FIRELIGHT_SIGHT,
  fireLightTicks,
  exposedByFirelight,
  hiddenTribute,
  spotRange,
  isInFirelight,
  medicineHeal,
  MEDICINE_HEAL,
  PACK_ODDS,
  perceives,
  rollPack,
  stepArena,
  Tile,
} from "@/game/sim/arena";
import { Rng } from "@/game/sim/rng";

/** 44x20 grass arena in the given biome with a pond (x 30–34), a patch of tall grass (x 8–10, y 12–14), and one tree at (20, 6). */
function testMap(biome: BiomeId = "forest"): ArenaMap {
  const width = 44;
  const height = 20;
  const tiles = new Uint8Array(width * height).fill(Tile.Grass);
  const cover = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1 || (x === 20 && y === 6)) tiles[i] = Tile.Tree;
      else if (x >= 30 && x <= 34 && y >= 6 && y <= 12) tiles[i] = Tile.Water;
      else if (x >= 8 && x <= 10 && y >= 12 && y <= 14) {
        tiles[i] = Tile.TallGrass;
        cover[i] = 1;
      }
    }
  }
  const shore = [];
  for (let y = 6; y <= 12; y++) shore.push({ x: 29.5, y: y + 0.5 });
  const plates = Array.from({ length: 6 }, (_, i) => ({ x: 4.5 + i, y: 3.5 }));
  return { id: `test-${biome}`, gamesNumber: 74, biome, width, height, tiles, center: { x: 8, y: 8 }, plates, shore, landmarks: [], cover, spaces: new Uint8Array(width * height), rooms: [] };
}

const entrant = (id: string, isPlayer: boolean, extra: Partial<Entrant> = {}): Entrant => ({
  id,
  name: id,
  district: 7,
  isPlayer,
  age: 16,
  build: "average",
  skills: {},
  personality: "loner",
  ...extra,
});

/** A running arena on the test map, with a bystander parked in the far corner so the Games don't end. */
function running(entrants: Entrant[], biome: BiomeId = "forest"): { map: ArenaMap; s: ArenaState } {
  const map = testMap(biome);
  const s = createArena(map, 7, [...entrants, entrant("bystander", false)]);
  s.items = [];
  const bystander = s.tributes.at(-1)!;
  bystander.pos = { x: 42.5, y: 18.5 };
  bystander.ai.thinkIn = 1e9;
  bystander.ai.nightOwl = true;
  s.tick = COUNTDOWN_TICKS - 1;
  stepArena(map, s);
  expect(s.phase).toBe("running");
  return { map, s };
}

/** Jumps to just before dusk on day `day` and steps into the night. */
function toNight(map: ArenaMap, s: ArenaState, day = 1) {
  s.tick = (day - 1) * DAY_TICKS + DAYLIGHT_TICKS - 1;
  stepArena(map, s);
}

const messages = (s: ArenaState) => s.events.flatMap((e) => (e.type === "message" ? [e.text] : []));

type Tribute = ArenaState["tributes"][number];
const fireAt = (s: ArenaState, pos: { x: number; y: number }, ownerId = "someone") => s.fires.push({ id: 9000 + s.fires.length, pos, litTick: s.tick, ownerId });

describe("fire starters", () => {
  it("turn up in about a third of backpacks and twice at the Cornucopia, with three uses", () => {
    const rng = new Rng(7);
    const n = 20_000;
    const share = Array.from({ length: n }, () => rollPack(rng)).filter((p) => p.fireStarter).length / n;
    expect(share).toBeCloseTo(PACK_ODDS.fireStarter, 1);
    const s = createArena(arenaMapFor(74, 1), 1, [entrant("p", true)]);
    const starters = s.items.filter((i) => i.kind === "fire_starter");
    expect(starters).toHaveLength(2);
    expect(starters.every((i) => i.amount === FIRE_STARTER_USES)).toBe(true);
  });

  it("come out of a pack with three uses", () => {
    const { map, s } = running([entrant("p", true)]);
    const p = s.tributes[0];
    p.pos = { x: 20.5, y: 10.5 };
    s.items.push({ id: 900, kind: "backpack", pos: { ...p.pos }, amount: 1, contents: { food: 1, bottle: false, rope: false, sleepingBag: false, knife: false, medicine: 0, arrows: 0, fireStarter: true } });
    stepArena(map, s, { interact: true });
    expect(p.fireStarter).toBe(FIRE_STARTER_USES);
    expect(messages(s)).toContain("Backpack: 1 ration, a fire starter.");
  });
});

describe("lighting a campfire", () => {
  it("takes longer with less fire-starting skill: 8 s at 0 stars down to 1 s at 5", () => {
    expect([0, 1, 2, 3, 4, 5].map(fireLightTicks)).toEqual([160, 130, 100, 70, 40, 20]);
    for (const level of [0, 5]) {
      const { map, s } = running([entrant("p", true, { skills: { fire_starting: level } })]);
      const p = s.tributes[0];
      Object.assign(p, { fireStarter: 3, pos: { x: 20.5, y: 14.5 } });
      toNight(map, s);
      stepArena(map, s, { fire: true });
      expect(p.lighting).toBeDefined();
      let ticks = 0;
      while (s.fires.length === 0 && ticks < 400) {
        stepArena(map, s);
        ticks++;
      }
      expect(ticks).toBe(fireLightTicks(level));
      expect(s.fires[0].pos).toEqual({ x: 20.5, y: 14.5 });
      expect(p.fireStarter).toBe(2);
      expect(messages(s)).toContain("The fire catches. It will burn until dawn. Fire starter: 2 uses left.");
    }
  });

  it("stops if the tribute moves or is hit", () => {
    const { map, s } = running([entrant("p", true), entrant("npc", false, { personality: "career" })]);
    const [p, npc] = s.tributes;
    Object.assign(p, { fireStarter: 3, pos: { x: 20.5, y: 14.5 } });
    npc.pos = { x: 40.5, y: 2.5 };
    toNight(map, s);
    stepArena(map, s, { fire: true });
    stepArena(map, s, { move: { x: 1, y: 0 } });
    expect(p.lighting).toBeUndefined();
    expect(messages(s)).toContain("You stop lighting the fire.");
    stepArena(map, s, { fire: true });
    expect(p.lighting).toBeDefined();
    Object.assign(npc, { pos: { x: p.pos.x + 0.9, y: p.pos.y }, melee: "sword" });
    npc.ai.targetId = "p";
    npc.ai.thinkIn = 1e9;
    for (let i = 0; i < 30 && p.lighting; i++) stepArena(map, s);
    expect(p.lighting).toBeUndefined();
    expect(p.fireStarter).toBe(3);
    expect(s.fires).toHaveLength(0);
  });

  it("only works at night, on dry open ground, out of trees and interiors, away from another fire", () => {
    const { map, s } = running([entrant("p", true, { skills: { swimming: 2 } })]);
    const p = s.tributes[0];
    const tryAt = (pos: { x: number; y: number }, extra: Partial<Tribute> = {}) => {
      Object.assign(p, { fireStarter: 3, pos, tree: undefined, lighting: undefined, ...extra });
      stepArena(map, s, { fire: true });
      return messages(s)[0];
    };
    expect(tryAt({ x: 20.5, y: 14.5 })).toBe("Save your fire starter for the night.");
    toNight(map, s);
    expect(tryAt({ x: 32.5, y: 9.5 })).toBe("You need dry ground for a fire.");
    expect(tryAt({ x: 20.5, y: 6.5 }, { tree: { x: 20, y: 6, phase: "top", left: 0, total: 1, base: { x: 20.5, y: 7.5 } } })).toBe("You can't light a fire up a tree.");
    map.spaces[14 * map.width + 25] = 1;
    map.rooms.push({ space: 1, kind: "cave", spot: { x: 25.5, y: 14.5 } });
    expect(tryAt({ x: 25.5, y: 14.5 })).toBe("Not in here: the smoke would choke you.");
    fireAt(s, { x: 15.5, y: 14.5 });
    expect(tryAt({ x: 16.5, y: 14.5 })).toBe("There's already a fire here.");
    expect(tryAt({ x: 16.5, y: 14.5 }, { fireStarter: 0 })).toBe("You have no fire starter.");
  });
});

describe("campfire warmth and lifetime", () => {
  it("keeps the cold off anyone close, awake or asleep without a bag", () => {
    const loss = (offset: number, sleep: boolean) => {
      const { map, s } = running([entrant("p", true)]);
      const p = s.tributes[0];
      toNight(map, s);
      fireAt(s, { x: 20.5, y: 14.5 });
      Object.assign(p, { pos: { x: 20.5 + offset, y: 14.5 }, hp: 80, sleepingBag: false });
      stepArena(map, s, { sleep });
      for (let i = 1; i < 100; i++) stepArena(map, s);
      return 80 - p.hp;
    };
    expect(loss(FIRE_WARM_RADIUS - 0.2, false)).toBeLessThanOrEqual(0);
    expect(loss(FIRE_WARM_RADIUS - 0.2, true)).toBeLessThanOrEqual(0);
    expect(loss(FIRE_WARM_RADIUS + 1, false)).toBeCloseTo(100 * COLD_DAMAGE, 5);
  });

  it("burns out at dawn", () => {
    const { map, s } = running([entrant("p", true)]);
    toNight(map, s);
    fireAt(s, { x: 20.5, y: 14.5 });
    s.tick = DAY_TICKS - 1;
    stepArena(map, s);
    expect(s.fires).toHaveLength(0);
  });
});

describe("firelight", () => {
  it("reaches FIRE_LIGHT_RADIUS tiles", () => {
    const s = { fires: [{ id: 1, pos: { x: 10, y: 10 }, litTick: 0, ownerId: "x" }] };
    expect(isInFirelight(s, { x: 10 + FIRE_LIGHT_RADIUS - 0.1, y: 10 })).toBe(true);
    expect(isInFirelight(s, { x: 10 + FIRE_LIGHT_RADIUS + 0.1, y: 10 })).toBe(false);
  });

  it("shows up a tribute from FIRELIGHT_SIGHT tiles at night, through cover and camouflage", () => {
    const map = testMap();
    const dark = { fires: [] } as unknown as ArenaState;
    const lit = { fires: [{ id: 1, pos: { x: 9.5, y: 14.5 }, litTick: 0, ownerId: "x" }] } as unknown as ArenaState;
    const viewer = { pos: { x: 9.5, y: 1.5 } };
    const target = { pos: { x: 9.5, y: 13.5 }, skills: { camouflage: 5 } };
    expect(exposedByFirelight(lit, target.pos)).toBe(true);
    expect(hiddenTribute(map, viewer, target, dark)).toBe(true);
    expect(hiddenTribute(map, viewer, target, lit)).toBe(false);
    expect(perceives(map, viewer, target, 5, dark)).toBe(false);
    expect(perceives(map, viewer, target, 5, lit)).toBe(true);
    expect(spotRange(target, 5, lit)).toBe(FIRELIGHT_SIGHT);
    expect(spotRange(target, 5, dark)).toBeLessThan(5);
    const at = (dx: number) => ({ pos: { x: 2.5 + dx, y: 4.5 }, skills: {} });
    const litAt = (dx: number) => ({ fires: [{ id: 1, pos: at(dx).pos, litTick: 0, ownerId: "x" }] }) as unknown as ArenaState;
    expect(perceives(map, at(0), at(FIRELIGHT_SIGHT - 0.5), 5, litAt(FIRELIGHT_SIGHT - 0.5))).toBe(true);
    expect(perceives(map, at(0), at(FIRELIGHT_SIGHT + 0.5), 5, litAt(FIRELIGHT_SIGHT + 0.5))).toBe(false);
  });

  it("draws hunters at night to a fire's glow from far off", () => {
    const { map, s } = running([entrant("p", true), entrant("hunter", false, { personality: "career" })]);
    const [p, hunter] = s.tributes;
    toNight(map, s);
    p.pos = { x: 38.5, y: 15.5 };
    fireAt(s, { x: 38.5, y: 16.5 }, "p");
    Object.assign(hunter, { pos: { x: 3.5, y: 15.5 }, melee: "sword" });
    hunter.ai.nightOwl = true;
    hunter.ai.thinkIn = 1;
    expect(Math.hypot(35, 1)).toBeLessThan(FIRE_GLOW_SIGHT);
    stepArena(map, s);
    expect(hunter.ai.goal).toEqual({ x: 38.5, y: 16.5 });
    for (let i = 0; i < 600 && hunter.ai.targetId !== "p"; i++) stepArena(map, s);
    expect(hunter.ai.targetId).toBe("p");
  });
});

describe("computer tributes and campfires", () => {
  it("light one to sleep by on a cold night when they have no sleeping bag", () => {
    const night = (biome: BiomeId, bag: boolean) => {
      const { map, s } = running([entrant("p", true), entrant("npc", false, { skills: { fire_starting: 3 } })], biome);
      const [p, npc] = s.tributes;
      p.pos = { x: 40.5, y: 2.5 };
      Object.assign(npc, { fireStarter: 3, sleepingBag: bag, pos: { x: 9.5, y: 13.5 } });
      toNight(map, s);
      npc.ai.nightOwl = false;
      npc.ai.thinkIn = 1;
      const hp = npc.hp;
      for (let i = 0; i < 300; i++) stepArena(map, s);
      return { fires: s.fires.filter((f) => f.ownerId === "npc").length, asleep: npc.asleep, lost: hp - npc.hp, uses: npc.fireStarter };
    };
    const cold = night("forest", false);
    expect(cold).toMatchObject({ fires: 1, asleep: true, uses: 2 });
    expect(cold.lost).toBeLessThan(fireLightTicks(3) * COLD_DAMAGE + 0.01);
    expect(night("forest", true)).toMatchObject({ fires: 0, asleep: true, uses: 3 });
    expect(night("swamp", false)).toMatchObject({ fires: 0, asleep: true, uses: 3 });
  });
});

describe("first aid", () => {
  it("adds 10 HP per star to a medicine kit: 40 at 0 stars, 90 at 5", () => {
    expect([0, 1, 2, 3, 4, 5].map((first_aid) => medicineHeal({ skills: { first_aid } }))).toEqual([40, 50, 60, 70, 80, 90]);
    expect(medicineHeal({ skills: {} })).toBe(MEDICINE_HEAL);
  });

  it("shows the amount actually healed", () => {
    const { map, s } = running([entrant("p", true, { skills: { first_aid: 5 } })]);
    const p = s.tributes[0];
    Object.assign(p, { medicine: 2, hp: 30 });
    stepArena(map, s, { heal: true });
    expect(messages(s)).toContain("You patch yourself up. +70 health.");
    expect(p.hp).toBe(100);
    p.hp = 0.5 + 99 - 90;
    stepArena(map, s, { heal: true });
    expect(messages(s)).toContain("You patch yourself up. +90 health.");
  });

  it("works for computer tributes too", () => {
    const { map, s } = running([entrant("p", true), entrant("medic", false, { skills: { first_aid: 4 } })]);
    const medic = s.tributes[1];
    s.tributes[0].pos = { x: 40.5, y: 2.5 };
    Object.assign(medic, { medicine: 1, hp: 20, pos: { x: 20.5, y: 4.5 } });
    medic.ai.thinkIn = 1;
    stepArena(map, s);
    expect(medic.medicine).toBe(0);
    expect(medic.hp).toBeCloseTo(100, 0);
  });
});

describe("determinism with campfires", () => {
  it("replays identically through a cold night", () => {
    const run = () => {
      const map = arenaMapFor(74, 9);
      const roster = generateRoster(9, { district: 7, gender: "male" });
      const s = createArena(map, 9, [
        { id: "player", name: "P", district: 7, isPlayer: true, age: 17, build: "average", skills: {} },
        ...roster.map((r) => ({ id: r.id, name: r.name, district: r.district, isPlayer: false, age: r.age, build: r.appearance.build, skills: r.trainedSkills, personality: r.personality })),
      ]);
      for (const t of s.tributes) t.fireStarter = 3;
      for (let i = 0; i < DAY_TICKS + 100 && s.phase !== "over"; i++) stepArena(map, s, { move: { x: Math.sin(i / 50), y: Math.cos(i / 70) }, fire: i === DAYLIGHT_TICKS + 40 });
      return JSON.stringify(s);
    };
    const a = run();
    expect(a).toBe(run());
    expect(JSON.parse(a).fires.length).toBe(0);
  }, 60_000);
});
