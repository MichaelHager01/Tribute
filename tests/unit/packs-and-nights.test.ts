import { describe, expect, it } from "vitest";
import { arenaMapFor } from "@/game/arenas/layout";
import { generateRoster } from "@/game/rules/roster";
import {
  type ArenaMap,
  type ArenaState,
  type BiomeId,
  BIOMES,
  BOTTLE_SIP_THIRST,
  BOTTLE_SIPS,
  COLD_DAMAGE,
  coldArena,
  COUNTDOWN_TICKS,
  createArena,
  DAY_TICKS,
  DAYLIGHT_TICKS,
  type Entrant,
  FULL_SLEEP_TICKS,
  PACK_ODDS,
  type PackContents,
  restFromSleep,
  rollPack,
  SLEEP_HURT_LOCKOUT,
  staminaCap,
  stepArena,
  isInTree,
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

const FULL_PACK: PackContents = { food: 2, bottle: true, rope: true, sleepingBag: true, knife: true, medicine: 1, arrows: 4 };
const messages = (s: ArenaState) => s.events.flatMap((e) => (e.type === "message" ? [e.text] : []));

describe("backpack contents", () => {
  it("roll by the published odds: 1–3 rations always, the rest by chance", () => {
    const rng = new Rng(42);
    const n = 20_000;
    const rolls = Array.from({ length: n }, () => rollPack(rng));
    const share = (f: (p: PackContents) => boolean) => rolls.filter(f).length / n;
    expect(rolls.every((p) => p.food >= 1 && p.food <= 3)).toBe(true);
    expect(share((p) => p.bottle)).toBeCloseTo(PACK_ODDS.bottle, 1);
    expect(share((p) => p.rope)).toBeCloseTo(PACK_ODDS.rope, 1);
    expect(share((p) => p.sleepingBag)).toBeCloseTo(PACK_ODDS.sleepingBag, 1);
    expect(share((p) => p.knife)).toBeCloseTo(PACK_ODDS.knife, 1);
    expect(share((p) => p.medicine > 0)).toBeCloseTo(PACK_ODDS.medicine, 1);
    expect(share((p) => p.arrows > 0)).toBeCloseTo(PACK_ODDS.arrows, 1);
    expect(rolls.every((p) => p.arrows === 0 || (p.arrows >= 3 && p.arrows <= 6))).toBe(true);
    expect(Object.keys(rolls[0])).not.toContain("iodine");
  });

  it("are fixed per Games seed and differ between Games", () => {
    const map = arenaMapFor(74, 1);
    const packs = (seed: number) => JSON.stringify(createArena(map, seed, [entrant("p", true)]).items.filter((i) => i.kind === "backpack").map((i) => i.contents));
    expect(packs(5)).toBe(packs(5));
    expect(packs(5)).not.toBe(packs(6));
    expect(createArena(map, 5, [entrant("p", true)]).items.filter((i) => i.kind === "backpack").every((i) => i.contents)).toBe(true);
  });

  it("open into the player's inventory, keeping arrows even without a bow", () => {
    const { map, s } = running([entrant("p", true)]);
    const p = s.tributes[0];
    p.pos = { x: 20.5, y: 10.5 };
    s.items.push({ id: 900, kind: "backpack", pos: { ...p.pos }, amount: 1, contents: FULL_PACK });
    stepArena(map, s, { interact: true });
    expect(p).toMatchObject({ food: 2, hasBottle: true, water: 0, rope: true, sleepingBag: true, melee: "knife", medicine: 1, arrows: 4, hasBow: false });
    expect(messages(s)).toContain("Backpack: 2 rations, a water bottle (empty), rope, a sleeping bag, a knife, a medicine kit, 4 arrows.");
  });

  it("leave duplicates on the ground for someone else", () => {
    const { map, s } = running([entrant("p", true)]);
    const p = s.tributes[0];
    p.pos = { x: 20.5, y: 10.5 };
    Object.assign(p, { hasBottle: true, water: 2, rope: true, sleepingBag: false, melee: "sword" });
    s.items.push({ id: 900, kind: "backpack", pos: { ...p.pos }, amount: 1, contents: FULL_PACK });
    stepArena(map, s, { interact: true });
    expect(p.water).toBe(2);
    expect(p.sleepingBag).toBe(true);
    expect(p.melee).toBe("sword");
    expect(s.items.map((i) => i.kind).sort()).toEqual(["bottle", "knife", "rope"]);
  });
});

describe("water bottle", () => {
  it("fills at water with E and gives three drinks anywhere with R", () => {
    const { map, s } = running([entrant("p", true)]);
    const p = s.tributes[0];
    Object.assign(p, { hasBottle: true, water: 0, pos: { x: 29.5, y: 9.5 }, thirst: 40 });
    stepArena(map, s, { interact: true });
    expect(p.water).toBe(BOTTLE_SIPS);
    expect(messages(s)).toContain("You drink and fill your water bottle.");
    p.pos = { x: 15.5, y: 10.5 };
    for (let i = 0; i < BOTTLE_SIPS; i++) {
      p.thirst = 20;
      stepArena(map, s, { drink: true });
      expect(p.thirst).toBeCloseTo(20 + BOTTLE_SIP_THIRST, 1);
      expect(p.water).toBe(BOTTLE_SIPS - 1 - i);
    }
    stepArena(map, s, { drink: true });
    expect(messages(s)).toContain("Your bottle is empty. Fill it at water with E.");
  });

  it("is used by computer tributes: they drink from it and refill it at the shore", () => {
    const { map, s } = running([entrant("p", true), entrant("npc", false)]);
    const [p, npc] = s.tributes;
    p.pos = { x: 2.5, y: 17.5 };
    Object.assign(npc, { hasBottle: true, water: 2, thirst: 50, pos: { x: 20.5, y: 4.5 } });
    npc.ai.thinkIn = 1;
    stepArena(map, s);
    expect(npc.water).toBe(1);
    expect(npc.thirst).toBeGreaterThan(80);
    Object.assign(npc, { water: 0, pos: { x: 29.5, y: 9.5 } });
    stepArena(map, s);
    expect(npc.water).toBe(BOTTLE_SIPS);
  });

  it("and the rest of a tribute's gear drop where they fall", () => {
    const { map, s } = running([entrant("p", true), entrant("npc", false)]);
    const npc = s.tributes[1];
    Object.assign(npc, { hasBottle: true, water: 2, rope: true, sleepingBag: true, hp: 0.01, pos: { x: 20.5, y: 10.5 } });
    s.tick = DAYLIGHT_TICKS + 1;
    s.tributes[0].pos = { x: 2.5, y: 17.5 };
    npc.thirst = 0;
    stepArena(map, s);
    expect(npc.alive).toBe(false);
    expect(s.items.find((i) => i.kind === "bottle")?.amount).toBe(2);
    expect(s.items.some((i) => i.kind === "rope")).toBe(true);
    expect(s.items.some((i) => i.kind === "sleeping_bag")).toBe(true);
  });
});

describe("computer tributes and backpacks", () => {
  it("skip packs once they have the usual gear and food, and grab them while missing something", () => {
    const { map, s } = running([entrant("p", true), entrant("geared", false), entrant("bare", false)]);
    const [p, geared, bare] = s.tributes;
    p.pos = { x: 2.5, y: 17.5 };
    Object.assign(geared, { hasBottle: true, rope: true, sleepingBag: true, fireStarter: 3, food: 3, pos: { x: 20.5, y: 4.5 } });
    bare.pos = { x: 20.5, y: 16.5 };
    for (const t of [geared, bare]) t.ai.thinkIn = 1e9;
    s.items.push({ id: 901, kind: "backpack", pos: { ...geared.pos }, amount: 1, contents: FULL_PACK });
    s.items.push({ id: 902, kind: "backpack", pos: { ...bare.pos }, amount: 1, contents: FULL_PACK });
    stepArena(map, s);
    expect(s.items.some((i) => i.id === 901)).toBe(true);
    expect(s.items.some((i) => i.id === 902)).toBe(false);
    expect(bare.sleepingBag).toBe(true);
  });
});

describe("sleep", () => {
  it("only at night, with Z to get up; the sleeper can't move", () => {
    const { map, s } = running([entrant("p", true)]);
    const p = s.tributes[0];
    p.pos = { x: 20.5, y: 10.5 };
    stepArena(map, s, { sleep: true });
    expect(p.asleep).toBe(false);
    expect(messages(s)).toContain("You can only sleep at night.");
    toNight(map, s);
    stepArena(map, s, { sleep: true });
    expect(p.asleep).toBe(true);
    const at = { ...p.pos };
    for (let i = 0; i < 10; i++) stepArena(map, s, { move: { x: 1, y: 0 }, attack: true });
    expect(p.pos).toEqual(at);
    stepArena(map, s, { sleep: true });
    expect(p.asleep).toBe(false);
  });

  it("isn't possible right after being hurt or in the water", () => {
    const { map, s } = running([entrant("p", true, { skills: { swimming: 2 } })]);
    const p = s.tributes[0];
    toNight(map, s);
    p.pos = { x: 20.5, y: 10.5 };
    p.hurtAt = s.tick - 10;
    stepArena(map, s, { sleep: true });
    expect(p.asleep).toBe(false);
    p.hurtAt = s.tick - SLEEP_HURT_LOCKOUT;
    p.pos = { x: 32.5, y: 9.5 };
    stepArena(map, s, { sleep: true });
    expect(p.asleep).toBe(false);
    expect(messages(s)).toContain("You can't sleep in the water.");
  });

  it("leaves a tribute vulnerable: an attack lands 1.5x harder and wakes them", () => {
    const { map, s } = running([entrant("p", true), entrant("npc", false, { personality: "career" })]);
    const [p, npc] = s.tributes;
    toNight(map, s);
    p.pos = { x: 20.5, y: 10.5 };
    stepArena(map, s, { sleep: true });
    Object.assign(npc, { pos: { x: 21.3, y: 10.5 }, melee: "sword", strength: 1 });
    npc.ai.targetId = "p";
    npc.ai.thinkIn = 1e9;
    let hit = 0;
    for (let i = 0; i < 20 && !hit; i++) {
      stepArena(map, s);
      hit = s.events.find((e) => e.type === "hit" && e.targetId === "p" && e.attackerId === "npc")?.type === "hit" ? 1 : 0;
      if (hit) {
        const e = s.events.find((x) => x.type === "hit" && x.targetId === "p" && x.attackerId === "npc");
        expect(e && e.type === "hit" && e.damage).toBeGreaterThanOrEqual(Math.floor(20 * 0.85 * 1.5));
      }
    }
    expect(hit).toBe(1);
    expect(p.asleep).toBe(false);
  });

  it("ends at dawn", () => {
    const { map, s } = running([entrant("p", true)]);
    const p = s.tributes[0];
    toNight(map, s);
    stepArena(map, s, { sleep: true });
    s.tick = DAY_TICKS - 1;
    stepArena(map, s);
    expect(p.asleep).toBe(false);
  });
});

describe("next-day stamina from last night's sleep", () => {
  it("is 50% with no sleep, 100% after a full night, linear in between", () => {
    expect(restFromSleep(0)).toBe(0.5);
    expect(restFromSleep(FULL_SLEEP_TICKS / 2)).toBe(0.75);
    expect(restFromSleep(FULL_SLEEP_TICKS)).toBe(1);
    expect(restFromSleep(FULL_SLEEP_TICKS * 3)).toBe(1);
  });

  it("never drops below 50% after sleepless nights, and one good night restores it", () => {
    const { map, s } = running([entrant("p", true)]);
    const p = s.tributes[0];
    p.pos = { x: 20.5, y: 10.5 };
    for (let day = 1; day <= 3; day++) {
      toNight(map, s, day);
      s.tick = day * DAY_TICKS - 1;
      stepArena(map, s);
      expect(p.rest).toBe(0.5);
      expect(p.stamina).toBeLessThanOrEqual(staminaCap(p));
    }
    for (let i = 0; i < 200; i++) stepArena(map, s);
    expect(p.stamina).toBeCloseTo(p.maxStamina * 0.5, 5);
    // Night 4: sleep the whole night in a bag.
    p.sleepingBag = true;
    p.hp = 100;
    toNight(map, s, 4);
    stepArena(map, s, { sleep: true });
    while (s.tick % DAY_TICKS !== 0) stepArena(map, s);
    expect(p.rest).toBe(1);
    expect(p.sleptTicks).toBeGreaterThanOrEqual(FULL_SLEEP_TICKS);
  });

  it("is 75% after sleeping half a full night", () => {
    const { map, s } = running([entrant("p", true, { traits: [] })]);
    const p = s.tributes[0];
    p.sleepingBag = true;
    toNight(map, s);
    s.tick = DAY_TICKS - FULL_SLEEP_TICKS / 2 - 1;
    stepArena(map, s, { sleep: true });
    while (s.tick % DAY_TICKS !== 0) stepArena(map, s);
    expect(p.rest).toBeCloseTo(0.75, 2);
  });
});

describe("cold nights", () => {
  it("are set per biome: forest, pine, and desert are cold; swamp, jungle, and the city stay warm", () => {
    const cold = Object.entries(BIOMES)
      .filter(([, b]) => b.coldNights)
      .map(([id]) => id)
      .sort();
    expect(cold).toEqual(["desert", "forest", "pine"]);
    expect(coldArena(arenaMapFor(74, 1))).toBe(true);
  });

  it("cost health to anyone not asleep in a sleeping bag", () => {
    const hpAfterNightTicks = (biome: BiomeId, setup: (p: ArenaState["tributes"][number]) => boolean, ticks = 100) => {
      const { map, s } = running([entrant("p", true)], biome);
      const p = s.tributes[0];
      p.pos = { x: 20.5, y: 10.5 };
      toNight(map, s);
      const sleep = setup(p);
      p.hp = 80;
      stepArena(map, s, { sleep });
      for (let i = 1; i < ticks; i++) stepArena(map, s);
      return 80 - p.hp;
    };
    const awake = hpAfterNightTicks("forest", () => false);
    expect(awake).toBeCloseTo(100 * COLD_DAMAGE, 5);
    expect(hpAfterNightTicks("forest", (p) => !(p.sleepingBag = false))).toBeCloseTo(100 * COLD_DAMAGE, 5);
    expect(hpAfterNightTicks("forest", (p) => (p.sleepingBag = true))).toBeLessThanOrEqual(0);
    expect(hpAfterNightTicks("swamp", () => false)).toBeLessThanOrEqual(0);
    expect(hpAfterNightTicks("desert", () => false)).toBeGreaterThan(0);
  });

  it("are slight, but can kill: 'Froze to death'", () => {
    expect(COLD_DAMAGE * (DAY_TICKS - DAYLIGHT_TICKS)).toBeLessThan(15);
    const { map, s } = running([entrant("p", true)]);
    const p = s.tributes[0];
    toNight(map, s);
    p.hp = 0.5;
    for (let i = 0; i < 200 && p.alive; i++) stepArena(map, s);
    expect(p.causeOfDeath).toBe("Froze to death");
  });
});

describe("computer tributes at night", () => {
  it("bed down in hiding, use their sleeping bags, and some stay up to hunt and pay for it", () => {
    let sleepers = 0;
    let owls = 0;
    let owlsTired = 0;
    let frozeInBag = 0;
    for (const seed of [3, 11, 29]) {
      const map = arenaMapFor(74, seed);
      const roster = generateRoster(seed, { district: 12, gender: "female" });
      const s = createArena(map, seed, [
        { id: "player", name: "P", district: 12, isPlayer: true, age: 16, build: "average", skills: {} },
        ...roster.map((r) => ({ id: r.id, name: r.name, district: r.district, isPlayer: false, age: r.age, build: r.appearance.build, skills: r.trainedSkills, personality: r.personality })),
      ]);
      const player = s.tributes[0];
      const everAsleep = new Set<string>();
      while (s.tick < DAY_TICKS + 5 && s.phase !== "over") {
        player.hp = 100;
        const before = new Map(s.tributes.map((t) => [t.id, t.hp]));
        stepArena(map, s);
        for (const t of s.tributes) {
          if (!t.alive || t.isPlayer) continue;
          if (t.asleep) everAsleep.add(t.id);
          if (t.asleep && t.sleepingBag && t.hp < before.get(t.id)! && !s.events.some((e) => e.type === "hit" && e.targetId === t.id && e.attackerId)) frozeInBag++;
        }
      }
      const npcs = s.tributes.filter((t) => !t.isPlayer && t.alive);
      sleepers += npcs.filter((t) => everAsleep.has(t.id)).length;
      const nightOwls = npcs.filter((t) => t.ai.nightOwl);
      owls += nightOwls.length;
      owlsTired += nightOwls.filter((t) => t.rest === 0.5).length;
    }
    expect(sleepers).toBeGreaterThan(owls);
    expect(owls).toBeGreaterThan(0);
    expect(owlsTired).toBe(owls);
    expect(frozeInBag).toBe(0);
  }, 120_000);
});

describe("sleeping in a tree", () => {
  const perch = (t: ArenaState["tributes"][number]) => {
    t.tree = { x: 20, y: 6, phase: "top", left: 0, total: 1, base: { x: 20.5, y: 7.5 } };
    t.pos = { x: 20.5, y: 6.5 };
  };

  it("needs rope to tie yourself to a branch", () => {
    const { map, s } = running([entrant("p", true)]);
    const p = s.tributes[0];
    perch(p);
    toNight(map, s);
    stepArena(map, s, { sleep: true });
    expect(p.asleep).toBe(false);
    expect(messages(s)).toContain("You need rope to tie yourself to a branch before you can sleep up here.");
    p.rope = true;
    stepArena(map, s, { sleep: true });
    expect(p.asleep).toBe(true);
    expect(isInTree(p)).toBe(true);
    expect(messages(s)[0]).toMatch(/^You rope yourself to a branch/);
  });

  it("isn't possible mid-climb", () => {
    const { map, s } = running([entrant("p", true, { skills: { climbing: 0 } })]);
    const p = s.tributes[0];
    p.rope = true;
    toNight(map, s);
    p.tree = { x: 20, y: 6, phase: "up", left: 60, total: 80, base: { x: 20.5, y: 7.5 } };
    stepArena(map, s, { sleep: true });
    expect(p.asleep).toBe(false);
  });

  it("still leaves you cold without a sleeping bag", () => {
    for (const bag of [false, true]) {
      const { map, s } = running([entrant("p", true)]);
      const p = s.tributes[0];
      perch(p);
      Object.assign(p, { rope: true, sleepingBag: bag });
      toNight(map, s);
      p.hp = 80;
      stepArena(map, s, { sleep: true });
      for (let i = 0; i < 99; i++) stepArena(map, s);
      if (bag) expect(p.hp).toBeGreaterThanOrEqual(80);
      else expect(80 - p.hp).toBeCloseTo(100 * COLD_DAMAGE, 5);
    }
  });

  it("is where computer tributes with rope and climbing go to bed; without rope they come down", () => {
    const night = (setup: (t: ArenaState["tributes"][number]) => void) => {
      const { map, s } = running([entrant("p", true), entrant("npc", false, { skills: { climbing: 3 } })]);
      const [p, npc] = s.tributes;
      p.pos = { x: 2.5, y: 17.5 };
      setup(npc);
      toNight(map, s);
      npc.ai.nightOwl = false;
      npc.ai.thinkIn = 1;
      for (let i = 0; i < 200; i++) stepArena(map, s);
      return npc;
    };
    const roped = night((t) => Object.assign(t, { rope: true, pos: { x: 21.5, y: 6.5 } }));
    expect(isInTree(roped)).toBe(true);
    expect(roped.asleep).toBe(true);
    const ropeless = night(perch);
    expect(isInTree(ropeless)).toBe(false);
    expect(ropeless.asleep).toBe(true);
  });
});

describe("determinism through a night", () => {
  it("replays identically", () => {
    const run = () => {
      const map = arenaMapFor(74, 9);
      const roster = generateRoster(9, { district: 7, gender: "male" });
      const s = createArena(map, 9, [
        { id: "player", name: "P", district: 7, isPlayer: true, age: 17, build: "average", skills: {} },
        ...roster.map((r) => ({ id: r.id, name: r.name, district: r.district, isPlayer: false, age: r.age, build: r.appearance.build, skills: r.trainedSkills, personality: r.personality })),
      ]);
      for (let i = 0; i < DAY_TICKS + 100 && s.phase !== "over"; i++) stepArena(map, s, { move: { x: Math.sin(i / 50), y: Math.cos(i / 70) }, sleep: i === DAYLIGHT_TICKS + 40 });
      return JSON.stringify(s);
    };
    expect(run()).toBe(run());
  }, 60_000);
});
