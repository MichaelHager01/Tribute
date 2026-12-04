import { describe, expect, it } from "vitest";
import { arenaMapFor } from "@/game/arenas/layout";
import { generateRoster } from "@/game/rules/roster";
import {
  type ArenaEvent,
  type ArenaMap,
  type ArenaState,
  canSwim,
  COUNTDOWN_TICKS,
  createArena,
  DROWN_DAMAGE,
  type Entrant,
  findPath,
  inWater,
  isDrowning,
  isPassable,
  playerResult,
  stepArena,
  SWIM_SPEED_BASE,
  SWIM_SPEED_PER_LEVEL,
  SWIM_STAMINA_DRAIN,
  SWIM_DRAIN_PER_LEVEL,
  swimSpeedFactor,
  swimStaminaDrain,
  Tile,
  tileAt,
} from "@/game/sim/arena";
import { route } from "@/game/sim/arena/step";
import { Rng } from "@/game/sim/rng";

/** 44x20 test arena: grass with a tree border and a lake from x=16 to x=27 that splits it in two. */
function lakeMap(): ArenaMap {
  const width = 44;
  const height = 20;
  const tiles = new Uint8Array(width * height).fill(Tile.Grass);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) tiles[y * width + x] = Tile.Tree;
      else if (x >= 16 && x <= 27) tiles[y * width + x] = Tile.Water;
    }
  }
  const shore = [];
  for (let y = 1; y < height - 1; y++) shore.push({ x: 15.5, y: y + 0.5 }, { x: 28.5, y: y + 0.5 });
  const plates = Array.from({ length: 6 }, (_, i) => ({ x: 4.5 + i, y: 3.5 }));
  return { id: "test-lake", gamesNumber: 74, biome: "forest", width, height, tiles, center: { x: 8, y: 10 }, plates, shore, landmarks: [], cover: new Uint8Array(width * height), spaces: new Uint8Array(width * height), rooms: [] };
}

const entrant = (id: string, isPlayer: boolean, swimming = 1, extra: Partial<Entrant> = {}): Entrant => ({
  id,
  name: id,
  district: 7,
  isPlayer,
  age: 16,
  build: "average",
  skills: { swimming },
  personality: "loner",
  ...extra,
});

/** A running arena (past the gong) with the given entrants on the lake map. */
function running(entrants: Entrant[], seed = 1): { map: ArenaMap; s: ArenaState } {
  const map = lakeMap();
  // A bystander standing still in the far corner keeps the Games from ending.
  const s = createArena(map, seed, [...entrants, entrant("bystander", false)]);
  const bystander = s.tributes.at(-1)!;
  bystander.pos = { x: 42.5, y: 18.5 };
  bystander.ai.thinkIn = 1e9;
  s.tick = COUNTDOWN_TICKS - 1;
  stepArena(map, s);
  expect(s.phase).toBe("running");
  return { map, s };
}

const east = { move: { x: 1, y: 0 } };

describe("water tiles", () => {
  it("are passable but not land", () => {
    expect(isPassable(Tile.Water)).toBe(true);
    expect(isPassable(Tile.Grass)).toBe(true);
    expect(isPassable(Tile.Tree)).toBe(false);
    expect(isPassable(Tile.Rock)).toBe(false);
  });

  it("are left out of land routes, and allowed (at a higher cost) when swimming", () => {
    const map = lakeMap();
    expect(findPath(map, { x: 14.5, y: 10.5 }, { x: 30.5, y: 10.5 })).toBeNull();
    const swim = findPath(map, { x: 14.5, y: 10.5 }, { x: 30.5, y: 10.5 }, 5000, true);
    expect(swim).not.toBeNull();
    expect(swim!.some((p) => tileAt(map, p.x, p.y) === Tile.Water)).toBe(true);
  });
});

describe("swimming", () => {
  it("lets a tribute with swimming skill walk into the water", () => {
    const { map, s } = running([entrant("p", true, 1)]);
    const p = s.tributes[0];
    p.pos = { x: 15.2, y: 10.5 };
    for (let i = 0; i < 40; i++) stepArena(map, s, east);
    expect(inWater(map, p.pos)).toBe(true);
    expect(p.pos.x).toBeGreaterThan(16.2);
  });

  it("keeps tributes with no swimming skill out of the water entirely", () => {
    expect(canSwim({ skills: {} })).toBe(false);
    expect(canSwim({ skills: { swimming: 1 } })).toBe(true);
    const { map, s } = running([entrant("p", true, 0)]);
    const p = s.tributes[0];
    p.pos = { x: 15.2, y: 10.5 };
    for (let i = 0; i < 40; i++) stepArena(map, s, east);
    expect(inWater(map, p.pos)).toBe(false);
    expect(p.pos.x).toBeLessThan(16);
    // Drinking from the shore still works.
    p.thirst = 20;
    stepArena(map, s, { interact: true });
    expect(p.thirst).toBeGreaterThan(99);
  });

  it("is drastically slower than walking, and faster with each swimming level", () => {
    const distanceIn = (swimming: number) => {
      const { map, s } = running([entrant("p", true, swimming)]);
      const p = s.tributes[0];
      p.pos = { x: 17.5, y: 10.5 };
      for (let i = 0; i < 20; i++) stepArena(map, s, east);
      return p.pos.x - 17.5;
    };
    const walk = (() => {
      const { map, s } = running([entrant("p", true)]);
      const p = s.tributes[0];
      p.pos = { x: 3.5, y: 10.5 };
      for (let i = 0; i < 20; i++) stepArena(map, s, east);
      return p.pos.x - 3.5;
    })();
    const d = [1, 2, 3, 4, 5].map(distanceIn);
    for (let i = 1; i < d.length; i++) expect(d[i]).toBeGreaterThan(d[i - 1]);
    expect(d[0] / walk).toBeCloseTo(SWIM_SPEED_BASE, 2);
    expect(d[4] / walk).toBeCloseTo(SWIM_SPEED_BASE + 4 * SWIM_SPEED_PER_LEVEL, 2);
    expect(d[0]).toBeLessThan(walk * 0.35);
    expect(d[4]).toBeGreaterThan(walk * 0.85);
    expect(d[4]).toBeLessThan(walk);
  });

  it("burns stamina, less with skill, and stamina doesn't come back in the water", () => {
    expect(swimStaminaDrain({ skills: { swimming: 1 } })).toBe(SWIM_STAMINA_DRAIN);
    expect(swimStaminaDrain({ skills: { swimming: 5 } })).toBeCloseTo(SWIM_STAMINA_DRAIN - 4 * SWIM_DRAIN_PER_LEVEL);
    expect(swimSpeedFactor({ skills: { swimming: 9 } })).toBeCloseTo(SWIM_SPEED_BASE + 4 * SWIM_SPEED_PER_LEVEL);

    const { map, s } = running([entrant("p", true)]);
    const p = s.tributes[0];
    p.pos = { x: 20.5, y: 10.5 };
    p.stamina = 60;
    // Treading water while standing still still drains.
    for (let i = 0; i < 50; i++) stepArena(map, s);
    expect(p.stamina).toBeCloseTo(60 - 50 * SWIM_STAMINA_DRAIN, 5);
    // Back on land it regenerates again.
    p.pos = { x: 10.5, y: 10.5 };
    const before = p.stamina;
    stepArena(map, s);
    expect(p.stamina).toBeGreaterThan(before);
  });

  it("can't run in the water: Shift does nothing", () => {
    const { map, s } = running([entrant("p", true)]);
    const p = s.tributes[0];
    p.pos = { x: 17.5, y: 10.5 };
    for (let i = 0; i < 10; i++) stepArena(map, s, { ...east, sprint: true });
    expect(p.sprinting).toBe(false);
    const sprintDist = p.pos.x - 17.5;
    const { map: m2, s: s2 } = running([entrant("p", true)]);
    s2.tributes[0].pos = { x: 17.5, y: 10.5 };
    for (let i = 0; i < 10; i++) stepArena(m2, s2, east);
    expect(sprintDist).toBeCloseTo(s2.tributes[0].pos.x - 17.5, 6);
  });

  it("can't attack in the water, but can still be hit from the bank", () => {
    const { map, s } = running([entrant("p", true), entrant("npc", false)]);
    const [p, npc] = s.tributes;
    p.pos = { x: 16.6, y: 10.5 };
    p.angle = Math.PI;
    npc.pos = { x: 15.4, y: 10.5 };
    npc.melee = "sword";
    stepArena(map, s, { attack: true, aim: Math.PI });
    const events: ArenaEvent[] = [...s.events];
    expect(events.some((e) => e.type === "swing" && e.tributeId === "p")).toBe(false);
    expect(events.some((e) => e.type === "message" && e.text === "You can't attack while swimming.")).toBe(true);
    // The armed tribute on land attacks the swimmer.
    npc.ai.targetId = "p";
    npc.ai.thinkIn = 999;
    let hit = false;
    for (let i = 0; i < 40 && !hit; i++) {
      stepArena(map, s);
      hit = s.events.some((e) => e.type === "hit" && e.targetId === "p" && e.attackerId === "npc");
    }
    expect(hit).toBe(true);
  });
});

describe("drowning", () => {
  it("starts at zero stamina in the water and stops on land", () => {
    const { map, s } = running([entrant("p", true)]);
    const p = s.tributes[0];
    p.pos = { x: 16.5, y: 10.5 };
    p.stamina = 0;
    expect(isDrowning(map, p)).toBe(true);
    stepArena(map, s);
    expect(p.hp).toBeCloseTo(100 - DROWN_DAMAGE, 5);
    // Swim back west to the bank.
    for (let i = 0; i < 60 && inWater(map, p.pos); i++) stepArena(map, s, { move: { x: -1, y: 0 } });
    expect(inWater(map, p.pos)).toBe(false);
    expect(isDrowning(map, p)).toBe(false);
    const hp = p.hp;
    for (let i = 0; i < 40; i++) stepArena(map, s);
    expect(p.hp).toBeGreaterThanOrEqual(hp);
    expect(p.stamina).toBeGreaterThan(0);
  });

  it("kills with a cannon and the cause 'Drowned'", () => {
    const { map, s } = running([entrant("p", true), entrant("npc", false)]);
    const [p, npc] = s.tributes;
    npc.pos = { x: 40.5, y: 17.5 };
    p.pos = { x: 21.5, y: 10.5 };
    p.melee = "sword";
    p.stamina = 0;
    const cannons: ArenaEvent[] = [];
    for (let i = 0; i < 1000 && p.alive; i++) {
      stepArena(map, s);
      cannons.push(...s.events.filter((e) => e.type === "cannon"));
    }
    expect(p.alive).toBe(false);
    expect(p.diedTick! - COUNTDOWN_TICKS).toBeLessThan(Math.ceil(100 / DROWN_DAMAGE) + 2);
    expect(p.causeOfDeath).toBe("Drowned");
    expect(cannons).toEqual([expect.objectContaining({ type: "cannon", tributeId: "p", cause: "Drowned" })]);
    expect(playerResult(s)?.causeOfDeath).toBe("Drowned");
    // Their sword washes up on the bank instead of sinking.
    const sword = s.items.find((i) => i.kind === "sword" && Math.abs(i.pos.x - 21.5) < 8);
    expect(sword).toBeDefined();
    expect(inWater(map, sword!.pos)).toBe(false);
  });
});

describe("computer tributes in the water", () => {
  it("turn back for land when stamina runs low", () => {
    const { map, s } = running([entrant("p", true), entrant("npc", false)]);
    const [p, npc] = s.tributes;
    p.pos = { x: 4.5, y: 17.5 };
    npc.pos = { x: 19.5, y: 10.5 };
    npc.stamina = 30;
    for (let i = 0; i < 600; i++) stepArena(map, s);
    expect(npc.alive).toBe(true);
    expect(inWater(map, npc.pos)).toBe(false);
    expect(npc.hp).toBeGreaterThan(95);
  });

  it("don't wade in to chase someone when they're too tired to swim", () => {
    const { map, s } = running([entrant("p", true), entrant("npc", false, 0, { personality: "career" })]);
    const [p, npc] = s.tributes;
    p.pos = { x: 20.5, y: 10.5 };
    p.stamina = 1000;
    npc.pos = { x: 14.5, y: 10.5 };
    npc.melee = "sword";
    npc.stamina = 40;
    for (let i = 0; i < 200; i++) {
      stepArena(map, s);
      p.stamina = 1000;
      npc.stamina = Math.min(npc.stamina, 40);
      expect(inWater(map, npc.pos)).toBe(false);
    }
  });

  it("only plan a swim they can finish", () => {
    // Across the 12-tile lake costs a non-swimmer about 86 stamina, a level-3 swimmer about 23.
    const setup = (swimming: number, stamina: number) => {
      const r = running([entrant("p", true), entrant("npc", false, swimming)]);
      const npc = r.s.tributes[1];
      r.s.tributes[0].pos = { x: 4.5, y: 17.5 };
      npc.pos = { x: 14.5, y: 10.5 };
      npc.stamina = stamina;
      return { ...r, npc };
    };
    const far = { x: 34.5, y: 10.5 };
    expect(route(lakeMap(), setup(0, 100).npc, far)).toBeNull();
    expect(route(lakeMap(), setup(3, 70).npc, far)).toBeNull();
    const { map, s, npc } = setup(3, 100);
    const path = route(map, npc, far);
    expect(path).not.toBeNull();
    npc.ai = { ...npc.ai, goal: far, goalKind: "wander", path: path!, thinkIn: 100_000 };
    for (let i = 0; i < 400 && npc.ai.path.length > 0; i++) stepArena(map, s);
    expect(npc.alive).toBe(true);
    expect(npc.pos.x).toBeGreaterThan(28);
    expect(npc.hp).toBe(100);
  });

  it("never drown when thrown into real arenas' water at any stamina", () => {
    let drowned = 0;
    let stranded = 0;
    let tested = 0;
    for (const [gamesNumber, seed] of [
      [74, 3],
      [75, 11],
      [76, 29],
      [77, 47],
      [78, 5],
      [80, 61],
    ] as const) {
      const map = arenaMapFor(gamesNumber, seed);
      const roster = generateRoster(seed, { district: 12, gender: "female" });
      const s = createArena(map, seed, [
        { id: "player", name: "P", district: 12, isPlayer: true, age: 16, build: "average", skills: {} },
        ...roster.map((r) => ({ id: r.id, name: r.name, district: r.district, isPlayer: false, age: r.age, build: r.appearance.build, skills: r.trainedSkills, personality: r.personality })),
      ]);
      const player = s.tributes[0];
      player.pos = { ...map.plates[0] };
      const water: { x: number; y: number }[] = [];
      for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (tileAt(map, x, y) === Tile.Water) water.push({ x: x + 0.5, y: y + 0.5 });
      expect(water.length).toBeGreaterThan(0);
      const rng = new Rng(seed);
      // Let the Bloodbath play out, then drop every computer tribute into the water.
      for (let i = 0; i < COUNTDOWN_TICKS + 20 * 40; i++) {
        player.hp = 100;
        stepArena(map, s);
      }
      const swimmers = s.tributes.filter((t) => t.alive && !t.isPlayer && canSwim(t));
      for (const t of swimmers) {
        t.pos = { ...rng.pick(water) };
        t.stamina = rng.range(5, t.maxStamina);
        t.hp = 100;
        t.ai.path = [];
        t.ai.targetId = undefined;
        t.tree = undefined;
      }
      tested += swimmers.length;
      for (let i = 0; i < 20 * 45; i++) {
        player.hp = 100;
        stepArena(map, s);
        for (const e of s.events) if (e.type === "cannon" && e.cause === "Drowned") drowned++;
      }
      stranded += swimmers.filter((t) => t.alive && inWater(map, t.pos) && t.stamina < 20).length;
    }
    expect(tested).toBeGreaterThan(5);
    expect(drowned).toBe(0);
    expect(stranded).toBe(0);
  }, 120_000);
});

describe("computer tributes with no swimming skill", () => {
  it("never path through water or set foot in it across real Games", () => {
    for (const [gamesNumber, seed] of [
      [74, 3],
      [76, 29],
      [78, 5],
    ] as const) {
      const map = arenaMapFor(gamesNumber, seed);
      const roster = generateRoster(seed, { district: 12, gender: "female" });
      const s = createArena(map, seed, [
        { id: "player", name: "P", district: 12, isPlayer: true, age: 16, build: "average", skills: {} },
        ...roster.map((r) => ({ id: r.id, name: r.name, district: r.district, isPlayer: false, age: r.age, build: r.appearance.build, skills: r.trainedSkills, personality: r.personality })),
      ]);
      const landlubbers = s.tributes.filter((t) => !t.isPlayer && !canSwim(t));
      expect(landlubbers.length).toBeGreaterThan(5);
      for (const t of landlubbers) {
        t.stamina = 1000;
        expect(route(map, t, { x: map.width / 2, y: map.height / 2 })?.some((p) => tileAt(map, p.x, p.y) === Tile.Water) ?? false).toBe(false);
      }
      for (const t of landlubbers) t.stamina = t.maxStamina;
      for (let i = 0; i < 20 * 60 * 3 && s.phase !== "over"; i++) {
        s.tributes[0].hp = 100;
        stepArena(map, s);
        for (const t of landlubbers) if (t.alive) expect(inWater(map, t.pos)).toBe(false);
      }
    }
  }, 120_000);
});

describe("determinism with water", () => {
  it("replays identically", () => {
    const run = () => {
      const map = arenaMapFor(75, 11);
      const roster = generateRoster(11, { district: 4, gender: "male" });
      const s = createArena(map, 11, [
        { id: "player", name: "P", district: 4, isPlayer: true, age: 17, build: "average", skills: { swimming: 4 } },
        ...roster.map((r) => ({ id: r.id, name: r.name, district: r.district, isPlayer: false, age: r.age, build: r.appearance.build, skills: r.trainedSkills, personality: r.personality })),
      ]);
      for (let i = 0; i < 3000 && s.phase !== "over"; i++) stepArena(map, s, { move: { x: Math.sin(i / 50), y: Math.cos(i / 70) } });
      return JSON.stringify(s);
    };
    expect(run()).toBe(run());
  });
});
