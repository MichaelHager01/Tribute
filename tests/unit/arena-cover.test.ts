import { describe, expect, it } from "vitest";
import {
  canSee,
  COUNTDOWN_TICKS,
  createArena,
  type Entrant,
  generate74thArena,
  hiddenFrom,
  inCover,
  stepArena,
  Tile,
  tileAt,
  walkableAt,
} from "@/game/sim/arena";

const map = generate74thArena();
const GRAIN = map.landmarks.find((l) => l.id === "grain-field")!.pos;
const OPEN = { x: 48.5, y: 46.5 };

/** A District 2 Career with a sword, facing the player, and nothing else in the arena. */
function duel(playerPos: { x: number; y: number }, careerPos: { x: number; y: number }) {
  const entrants: Entrant[] = [
    { id: "player", name: "Wren", district: 12, isPlayer: true, age: 15, build: "average", skills: {} },
    { id: "career", name: "Brutus", district: 2, isPlayer: false, age: 18, build: "sturdy", skills: { sword: 3 } },
  ];
  const s = createArena(map, 21, entrants);
  s.phase = "running";
  s.tick = COUNTDOWN_TICKS + 60 * 20;
  s.items = [];
  const [player, career] = s.tributes;
  player.pos = { ...playerPos };
  career.pos = { ...careerPos };
  career.melee = "sword";
  career.ai.thinkIn = 1;
  return { s, player, career };
}

describe("hiding cover in the 74th", () => {
  it("marks the grain field and the tall-grass patches as cover, and nothing else", () => {
    let tallGrass = 0;
    for (let i = 0; i < map.tiles.length; i++) {
      const t = map.tiles[i];
      if (t === Tile.TallGrass) tallGrass++;
      expect(map.cover[i] === 1).toBe(t === Tile.Wheat || t === Tile.TallGrass);
    }
    expect(tallGrass).toBeGreaterThan(30);
    expect(inCover(map, GRAIN)).toBe(true);
    expect(inCover(map, OPEN)).toBe(false);
    expect(inCover(map, map.center)).toBe(false);
    for (const p of map.plates) expect(inCover(map, p)).toBe(false);
  });

  it("keeps tall grass walkable and off the open plain", () => {
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (tileAt(map, x, y) !== Tile.TallGrass) continue;
        expect(walkableAt(map, x + 0.5, y + 0.5)).toBe(true);
        expect(Math.hypot(x - map.center.x, y - map.center.y)).toBeGreaterThan(14);
      }
    }
  });
});

describe("visibility rule", () => {
  it("shows a tribute in cover only to the 8 tiles around them", () => {
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const viewer = { x: GRAIN.x + dx, y: GRAIN.y + dy };
        const adjacent = Math.max(Math.abs(dx), Math.abs(dy)) <= 1;
        expect(hiddenFrom(map, viewer, GRAIN)).toBe(!adjacent);
        expect(canSee(map, viewer, GRAIN, 9)).toBe(adjacent);
      }
    }
  });

  it("goes by tiles, not distance", () => {
    const gx = Math.floor(GRAIN.x);
    expect(hiddenFrom(map, { x: gx + 1.95, y: GRAIN.y }, { x: gx + 0.05, y: GRAIN.y })).toBe(false);
    expect(hiddenFrom(map, { x: gx + 2.05, y: GRAIN.y }, { x: gx + 0.95, y: GRAIN.y })).toBe(true);
  });

  it("leaves tributes in the open visible at range", () => {
    expect(canSee(map, { x: OPEN.x + 5, y: OPEN.y }, OPEN, 9)).toBe(true);
    expect(hiddenFrom(map, { x: GRAIN.x + 5, y: GRAIN.y }, OPEN)).toBe(false);
  });

  it("hides tributes in cover whether or not the viewer is in cover too", () => {
    const inGrain = { x: GRAIN.x + 4, y: GRAIN.y };
    expect(inCover(map, inGrain)).toBe(true);
    expect(canSee(map, inGrain, GRAIN, 9)).toBe(false);
  });
});

describe("computer tributes and cover", () => {
  it("hunts a player in the open but cannot sense one hidden in the grain", () => {
    const open = duel(OPEN, { x: OPEN.x + 4, y: OPEN.y });
    stepArena(map, open.s);
    expect(open.career.ai.targetId).toBe("player");

    const hidden = duel(GRAIN, { x: GRAIN.x + 4, y: GRAIN.y });
    stepArena(map, hidden.s);
    expect(hidden.career.ai.targetId).toBeUndefined();
    for (let i = 0; i < 40; i++) {
      hidden.career.pos = { x: GRAIN.x + 4, y: GRAIN.y };
      stepArena(map, hidden.s);
    }
    expect(hidden.player.hp).toBe(hidden.player.maxHp);
  });

  it("spots a hidden player from an adjacent tile", () => {
    const { s, career } = duel(GRAIN, { x: GRAIN.x + 1, y: GRAIN.y + 1 });
    stepArena(map, s);
    expect(career.ai.targetId).toBe("player");
  });

  it("loses its target when the player slips into cover, and doesn't retaliate blind", () => {
    const { s, player, career } = duel(OPEN, { x: OPEN.x + 4, y: OPEN.y });
    expect(inCover(map, player.pos)).toBe(false);
    stepArena(map, s);
    expect(career.ai.targetId).toBe("player");
    player.pos = { ...GRAIN };
    career.pos = { x: GRAIN.x + 5, y: GRAIN.y };
    stepArena(map, s);
    expect(career.ai.targetId).toBeUndefined();
    career.ai.targetId = "player";
    career.ai.thinkIn = 1;
    stepArena(map, s);
    expect(career.ai.targetId).toBeUndefined();
  });

  it("replays identically with tributes moving in and out of cover", () => {
    const run = () => {
      const { s } = duel(GRAIN, { x: GRAIN.x + 4, y: GRAIN.y });
      for (let i = 0; i < 400; i++) stepArena(map, s, { move: { x: i % 80 < 40 ? 1 : -1, y: 0 } });
      return s;
    };
    expect(run()).toEqual(run());
  });
});
