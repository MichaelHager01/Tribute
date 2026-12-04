import { describe, expect, it } from "vitest";
import { generateRoster } from "@/game/rules/roster";
import {
  aliveCount,
  arenaStats,
  COUNTDOWN_TICKS,
  createArena,
  type Entrant,
  findPath,
  generate74thArena,
  playerResult,
  stepArena,
  Tile,
  tileAt,
  walkableAt,
} from "@/game/sim/arena";

const map = generate74thArena();

function entrants(seed: number, playerIsAi = false): Entrant[] {
  const roster = generateRoster(seed, { district: 12, gender: "female" });
  return [
    { id: "player", name: "Wren", district: 12, isPlayer: !playerIsAi, age: 15, build: "average", skills: { archery: 2 } },
    ...roster.map((r) => ({ id: r.id, name: r.name, district: r.district, isPlayer: false, age: r.age, build: r.appearance.build, skills: r.skills })),
  ];
}

function runToEnd(seed: number) {
  const s = createArena(map, seed, entrants(seed, true));
  while (s.phase !== "over" && s.tick < 36_000) stepArena(map, s);
  return s;
}

describe("74th arena map", () => {
  it("has the canon landmarks and a launch ring of 24 plates", () => {
    expect(map.plates).toHaveLength(24);
    for (const p of map.plates) expect(tileAt(map, p.x, p.y)).toBe(Tile.Plate);
    expect(tileAt(map, map.center.x, map.center.y - 3)).toBe(Tile.Cornucopia);
    expect(map.rooms[0]).toMatchObject({ space: 1, kind: "cornucopia" });
    const counts = new Map<number, number>();
    for (const t of map.tiles) counts.set(t, (counts.get(t) ?? 0) + 1);
    for (const t of [Tile.Tree, Tile.Water, Tile.Wheat, Tile.Cave, Tile.Rock]) expect(counts.get(t) ?? 0).toBeGreaterThan(20);
    expect(map.shore.length).toBeGreaterThan(20);
  });

  it("is the same every time", () => {
    expect(generate74thArena().tiles).toEqual(map.tiles);
  });

  it("can path from the Cornucopia to the cave, the grain field, and the farthest drinking spot", () => {
    const from = map.plates[0];
    const at = (id: string) => map.landmarks.find((l) => l.id === id)!.pos;
    const farShore = map.shore.reduce((a, b) => (Math.hypot(b.x - from.x, b.y - from.y) > Math.hypot(a.x - from.x, a.y - from.y) ? b : a));
    for (const to of [at("cave"), at("grain-field"), farShore]) {
      const path = findPath(map, from, to, 20_000);
      expect(path).not.toBeNull();
      for (const p of path!) expect(walkableAt(map, p.x, p.y)).toBe(true);
    }
  });
});

describe("arena simulation", () => {
  it("replays identically from the same seed and inputs", () => {
    const run = () => {
      const s = createArena(map, 9, entrants(9));
      for (let i = 0; i < 1500; i++) stepArena(map, s, { move: { x: 0, y: i > COUNTDOWN_TICKS ? 1 : 0 }, attack: i % 30 === 0 });
      return s;
    };
    expect(run()).toEqual(run());
  });

  it("every Games ends with one victor inside 30 minutes", () => {
    for (const seed of [1, 2, 3]) {
      const s = runToEnd(seed);
      expect(s.phase).toBe("over");
      expect(aliveCount(s)).toBe(1);
      expect(s.tick).toBeLessThan(30 * 60 * 20);
      const placements = s.tributes.map((t) => t.placement).sort((a, b) => a! - b!);
      expect(placements).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    }
  }, 30_000);

  it("warns once, then sets off the mines if the player leaves the plate early", () => {
    const s = createArena(map, 3, entrants(3));
    stepArena(map, s, { move: { x: 0, y: 1 } });
    expect(s.events.some((e) => e.type === "warning")).toBe(true);
    const player = s.tributes.find((t) => t.isPlayer)!;
    expect(player.alive).toBe(true);
    for (let i = 0; i < 3 && s.phase !== "over"; i++) stepArena(map, s, { move: { x: 0, y: 1 } });
    expect(player.alive).toBe(false);
    expect(playerResult(s)).toMatchObject({ won: false, placement: 24, causeOfDeath: "Stepped off the plate before the gong", daysSurvived: 1 });
  });

  it("drains hunger and thirst and hurts tributes who run dry", () => {
    const s = createArena(map, 4, entrants(4).slice(0, 2));
    s.phase = "running";
    s.tick = COUNTDOWN_TICKS;
    const p = s.tributes[0];
    p.thirst = 0.01;
    for (let i = 0; i < 200; i++) stepArena(map, s);
    expect(p.thirst).toBe(0);
    expect(p.hunger).toBeLessThan(100);
    expect(p.hp).toBeLessThan(100);
  });

  it("melee and arrows deal more damage with more skill", () => {
    const hitWith = (skill: number, bow: boolean) => {
      const s = createArena(map, 5, entrants(5).slice(0, 2));
      s.phase = "running";
      s.tick = COUNTDOWN_TICKS;
      const [a, b] = s.tributes;
      b.isPlayer = true;
      a.isPlayer = false;
      a.pos = { x: 40.5, y: 39.5 };
      b.pos = { x: bow ? 45.5 : 41.4, y: 39.5 };
      a.angle = 0;
      a.melee = "sword";
      a.skills = { sword: skill, archery: skill };
      if (bow) Object.assign(a, { hasBow: true, arrows: 5, equipped: "bow" });
      const before = b.hp;
      a.ai.thinkIn = 999;
      a.ai.targetId = b.id;
      for (let i = 0; i < (bow ? 12 : 2); i++) stepArena(map, s, {});
      return before - b.hp;
    };
    expect(hitWith(0, false)).toBeGreaterThan(10);
    expect(hitWith(5, false)).toBeGreaterThan(hitWith(0, false));
    expect(hitWith(3, true)).toBeGreaterThan(15);
  });

  it("lets the player pick up a weapon and drink at the lake", () => {
    const s = createArena(map, 6, entrants(6).slice(0, 2));
    s.phase = "running";
    s.tick = COUNTDOWN_TICKS;
    const p = s.tributes[0];
    s.items.push({ id: 999, kind: "spear", pos: { ...p.pos }, amount: 1 });
    stepArena(map, s, { interact: true });
    expect(p.melee).toBe("spear");
    s.items = [];
    p.pos = { ...map.shore[0] };
    p.thirst = 20;
    stepArena(map, s, { interact: true });
    expect(p.thirst).toBeGreaterThan(99.9);
  });

  it("applies build, age, and trait bonuses with caps", () => {
    const base: Entrant = { id: "x", name: "X", district: 11, isPlayer: true, age: 16, build: "average", skills: { archery: 5, climbing: 1 } };
    const s = arenaStats({ ...base, traits: ["hunter", "orchard_climber"] });
    expect(s.skills.archery).toBe(5);
    expect(s.skills.climbing).toBe(2);
    expect(arenaStats({ ...base, build: "slight" }).speed).toBeGreaterThan(arenaStats(base).speed);
    expect(arenaStats({ ...base, age: 13 }).strength).toBeLessThan(arenaStats(base).strength);
    expect(arenaStats({ ...base, traits: ["miners_lungs"] }).maxStamina).toBe(110);
  });
});

describe("dev fast Games", () => {
  it("lets the player win in under 30 seconds of Games time", () => {
    const s = createArena(map, 11, entrants(11), { fast: true });
    while (s.phase !== "over" && s.tick < 2000) stepArena(map, s, {});
    expect(s.phase).toBe("over");
    expect(s.tick).toBeLessThan(COUNTDOWN_TICKS + 30 * 20);
    expect(playerResult(s)).toMatchObject({ won: true, placement: 1, daysSurvived: 1 });
  });

  it("is off unless asked for", () => {
    expect(createArena(map, 11, entrants(11)).fast).toBeUndefined();
  });
});
