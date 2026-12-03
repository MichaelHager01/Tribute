import { describe, expect, it } from "vitest";
import { arenaMapFor } from "@/game/arenas/layout";
import { generateRoster } from "@/game/rules/roster";
import {
  type ArenaEvent,
  type ArenaMap,
  type ArenaState,
  COUNTDOWN_TICKS,
  createArena,
  GONG_REACTION_TICKS,
  RUN_MIN_STAMINA,
  RUN_SPEED,
  RUN_STAMINA_DRAIN,
  STAMINA_REGEN,
  stepArena,
} from "@/game/sim/arena";

function games(gamesNumber: number, seed: number): { map: ArenaMap; s: ArenaState } {
  const map = arenaMapFor(gamesNumber, seed);
  const roster = generateRoster(seed, { district: 12, gender: "female" });
  const s = createArena(map, seed, [
    { id: "player", name: "P", district: 12, isPlayer: true, age: 16, build: "average", skills: { archery: 1, climbing: 1 } },
    ...roster.map((r) => ({
      id: r.id,
      name: r.name,
      district: r.district,
      isPlayer: false,
      age: r.age,
      build: r.appearance.build,
      skills: r.trainedSkills,
      personality: r.personality,
    })),
  ]);
  return { map, s };
}

/** Plays the first 30 seconds after the gong with a scripted player. Returns whether they were hit. */
function firstThirtySeconds(gamesNumber: number, seed: number, mode: "flee" | "charge"): { hit: boolean; dead: boolean } {
  const { map, s } = games(gamesNumber, seed);
  const p = s.tributes[0];
  let hit = false;
  for (let t = 0; t < COUNTDOWN_TICKS + 600 && p.alive && s.phase !== "over"; t++) {
    const sign = mode === "charge" ? -1 : 1;
    const near = Math.hypot(p.pos.x - map.center.x, p.pos.y - map.center.y) < 2.5;
    const move = mode === "charge" && near ? { x: 0, y: 0 } : { x: (p.pos.x - map.center.x) * sign, y: (p.pos.y - map.center.y) * sign };
    stepArena(map, s, s.phase === "running" ? { move, sprint: true, interact: mode === "charge", attack: mode === "charge" && t % 7 === 0 } : {});
    if ((s.events as ArenaEvent[]).some((e) => e.type === "hit" && e.targetId === "player" && e.attackerId)) hit = true;
  }
  return { hit, dead: !p.alive };
}

const ARENAS = [3, 31, 74];
const SEEDS = Array.from({ length: 12 }, (_, i) => 500 + i * 41);

describe("the Bloodbath is survivable for a tribute who runs", () => {
  it("lets a fleeing player with average skills escape unharmed in most runs", () => {
    let escaped = 0;
    let runs = 0;
    for (const g of ARENAS) for (const seed of SEEDS) {
      runs++;
      if (!firstThirtySeconds(g, seed, "flee").hit) escaped++;
    }
    expect(escaped / runs).toBeGreaterThanOrEqual(0.8);
  }, 60_000);

  it("is still deadly for a player who charges the Cornucopia", () => {
    let attacked = 0;
    let runs = 0;
    for (const g of ARENAS) for (const seed of SEEDS.slice(0, 6)) {
      runs++;
      if (firstThirtySeconds(g, seed, "charge").hit) attacked++;
    }
    expect(attacked / runs).toBeGreaterThanOrEqual(0.6);
  }, 60_000);

  it("shuffles launch plates, so the player isn't always beside the same tributes", () => {
    const plates = new Set(SEEDS.map((seed) => JSON.stringify(games(74, seed).s.tributes[0].pos)));
    expect(plates.size).toBeGreaterThan(5);
    expect(games(74, 9).s.tributes[0].pos).toEqual(games(74, 9).s.tributes[0].pos);
  });

  it("gives computer tributes a moment to react to the gong", () => {
    const { map, s } = games(74, 11);
    const start = s.tributes.map((t) => ({ ...t.pos }));
    for (let t = 0; t < COUNTDOWN_TICKS + GONG_REACTION_TICKS[0] - 1; t++) stepArena(map, s, {});
    s.tributes.slice(1).forEach((t, i) => expect(t.pos).toEqual(start[i + 1]));
  });
});

describe("running", () => {
  function runningPlayer() {
    const { map, s } = games(74, 21);
    s.phase = "running";
    s.tick = COUNTDOWN_TICKS + 100;
    for (const t of s.tributes.slice(1)) t.alive = false;
    s.tributes.push({ ...s.tributes[1], id: "x", alive: true, pos: { x: 5, y: 5 } });
    const p = s.tributes[0];
    p.pos = { x: map.center.x, y: map.center.y + 5 };
    return { map, s, p };
  }

  it("is faster than walking and drains stamina; walking recovers it", () => {
    const { map, s, p } = runningPlayer();
    const before = { ...p.pos };
    stepArena(map, s, { move: { x: 0, y: 1 }, sprint: true });
    const run = Math.hypot(p.pos.x - before.x, p.pos.y - before.y);
    expect(p.sprinting).toBe(true);
    expect(p.stamina).toBeCloseTo(p.maxStamina - RUN_STAMINA_DRAIN);
    const mid = { ...p.pos };
    stepArena(map, s, { move: { x: 0, y: 1 } });
    const walk = Math.hypot(p.pos.x - mid.x, p.pos.y - mid.y);
    expect(run / walk).toBeCloseTo(RUN_SPEED, 1);
    expect(p.stamina).toBeCloseTo(p.maxStamina - RUN_STAMINA_DRAIN + STAMINA_REGEN);
    expect(RUN_STAMINA_DRAIN).toBeGreaterThan(STAMINA_REGEN * 2);
  });

  it("stops when stamina runs out and needs some back before running again", () => {
    const { map, s, p } = runningPlayer();
    p.stamina = 1;
    stepArena(map, s, { move: { x: 0, y: 1 }, sprint: true });
    stepArena(map, s, { move: { x: 0, y: 1 }, sprint: true });
    expect(p.stamina).toBeLessThan(RUN_MIN_STAMINA);
    expect(p.sprinting).toBe(false);
    p.stamina = RUN_MIN_STAMINA;
    stepArena(map, s, { move: { x: 0, y: 1 }, sprint: true });
    expect(p.sprinting).toBe(true);
  });

  it("can't attack while running", () => {
    const { map, s } = runningPlayer();
    stepArena(map, s, { move: { x: 0, y: 1 }, sprint: true, attack: true });
    expect(s.events.some((e) => e.type === "swing")).toBe(false);
    expect(s.events.some((e) => e.type === "message" && e.text.includes("can't attack while running"))).toBe(true);
    stepArena(map, s, { attack: true });
    expect(s.events.some((e) => e.type === "swing")).toBe(true);
  });

  it("computer tributes never land a blow while running either", () => {
    const { map, s } = games(74, 33);
    for (let t = 0; t < COUNTDOWN_TICKS + 2400; t++) {
      stepArena(map, s, {});
      for (const e of s.events) {
        if (e.type !== "swing") continue;
        expect(s.tributes.find((x) => x.id === e.tributeId)?.sprinting).toBe(false);
      }
    }
  });

  it("stays deterministic", () => {
    const run = () => {
      const { map, s } = games(31, 7);
      for (let t = 0; t < COUNTDOWN_TICKS + 400; t++) stepArena(map, s, { move: { x: 1, y: 0 }, sprint: t % 3 !== 0 });
      return s;
    };
    expect(run()).toEqual(run());
  });
});
