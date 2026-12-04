import { describe, expect, it } from "vitest";
import {
  CAMO_RANGE_PER_STAR,
  COUNTDOWN_TICKS,
  createArena,
  type Entrant,
  exposedByFirelight,
  FOOTPRINT_MAX_TICKS,
  footprintLifetimeTicks,
  generate74thArena,
  hiddenTribute,
  inCover,
  perceives,
  spaceAt,
  spotRange,
  stepArena,
  Tile,
  tileAt,
  visibleFootprints,
} from "@/game/sim/arena";
import { updateFootprints } from "@/game/sim/arena/tracking";

const map = generate74thArena();
const OPEN = { x: 48.5, y: 46.5 };
const GRAIN = map.landmarks.find((l) => l.id === "grain-field")!.pos;
const cave = map.rooms.find((r) => r.kind === "cave")!;
const horn = map.rooms.find((r) => r.kind === "cornucopia")!;

function arena(skills: { player?: Record<string, number>; npc?: Record<string, number> } = {}, npcExtra: Partial<Entrant> = {}) {
  const s = createArena(map, 3, [
    { id: "player", name: "Wren", district: 12, isPlayer: true, age: 16, build: "average", skills: { ...skills.player } },
    { id: "npc", name: "Cato", district: 2, isPlayer: false, age: 18, build: "sturdy", skills: { ...skills.npc }, personality: "career", ...npcExtra },
  ]);
  s.phase = "running";
  s.tick = COUNTDOWN_TICKS + 120 * 20;
  s.items = [];
  const [player, npc] = s.tributes;
  player.pos = { ...OPEN };
  npc.pos = { x: OPEN.x, y: OPEN.y - 20 };
  npc.ai.thinkIn = 999;
  return { s, player, npc };
}

/** Walks the player east for `ticks` ticks. */
function walk(s: ReturnType<typeof arena>["s"], ticks: number, x = 1, y = 0) {
  for (let i = 0; i < ticks; i++) stepArena(map, s, { move: { x, y } });
}

describe("footprints", () => {
  it("stay visible 3 s per tracking star, none at 0", () => {
    expect([0, 1, 2, 3, 4, 5].map(footprintLifetimeTicks)).toEqual([0, 60, 120, 180, 240, 300]);
    expect(FOOTPRINT_MAX_TICKS).toBe(300);
  });

  it("are laid every 0.3 s while moving on land, pointing the way the tribute walked", () => {
    const { s, player } = arena();
    walk(s, 30);
    const mine = s.footprints!.filter((f) => f.by === "player");
    expect(mine.length).toBe(5);
    for (const f of mine) expect(f.angle).toBeCloseTo(0);
    const before = s.footprints!.length;
    for (let i = 0; i < 30; i++) stepArena(map, s);
    expect(s.footprints!.filter((f) => f.by === "player").length).toBe(mine.length);
    walk(s, 30, 0, 1);
    expect(s.footprints!.filter((f) => f.by === "player").at(-1)!.angle).toBeCloseTo(Math.PI / 2);
    expect(before).toBeGreaterThan(0);
    expect(player.alive).toBe(true);
  });

  it("aren't left in water, up a tree, or on the Cornucopia's metal floor, but are on a cave floor", () => {
    const { s, player } = arena();
    const prints = (setup: () => void) => {
      s.footprints = [];
      setup();
      for (let i = 0; i < 12; i++) {
        player.moving = true;
        s.tick++;
        updateFootprints(map, s);
      }
      return s.footprints.filter((f) => f.by === "player").length;
    };
    let water = { x: 0, y: 0 };
    for (let i = 0; i < map.tiles.length; i++) if (map.tiles[i] === Tile.Water) water = { x: (i % map.width) + 0.5, y: Math.floor(i / map.width) + 0.5 };
    expect(prints(() => (player.pos = { ...water }))).toBe(0);
    expect(prints(() => (player.pos = { ...horn.spot }))).toBe(0);
    expect(prints(() => {
      player.pos = { ...OPEN };
      player.tree = { x: 1, y: 1, phase: "top", left: 0, total: 1, base: { ...OPEN } };
    })).toBe(0);
    player.tree = undefined;
    expect(prints(() => (player.pos = { ...cave.spot }))).toBeGreaterThan(0);
    expect(prints(() => (player.pos = { ...OPEN }))).toBeGreaterThan(0);
  });

  it("show only to trackers, for their tracking time, fading, never their own, and vanish after 15 s", () => {
    const { s, player, npc } = arena({ player: { tracking: 1 }, npc: { tracking: 5 } });
    npc.pos = { x: OPEN.x, y: OPEN.y + 3 };
    walk(s, 30);
    expect(visibleFootprints(map, s, player)).toHaveLength(0);
    const seen = visibleFootprints(map, s, npc);
    expect(seen.length).toBe(5);
    for (const { fade } of seen) expect(fade).toBeGreaterThan(0);
    expect(seen[0].fade).toBeLessThan(seen[seen.length - 1].fade);

    player.skills = {};
    player.pos = { x: OPEN.x - 6, y: OPEN.y };
    npc.skills = { tracking: 0 };
    expect(visibleFootprints(map, s, npc)).toHaveLength(0);
    const tracker = (level: number) => ({ ...npc, id: "watcher", skills: { tracking: level } });
    for (let i = 0; i < 70; i++) stepArena(map, s);
    expect(visibleFootprints(map, s, tracker(1))).toHaveLength(0);
    expect(visibleFootprints(map, s, tracker(5)).length).toBeGreaterThan(0);
    for (let i = 0; i < 260; i++) stepArena(map, s);
    expect(s.footprints!.filter((f) => f.by === "player")).toHaveLength(0);
  });

  it("show a tribute's trail even while the tribute itself is hidden in cover", () => {
    const { s, player, npc } = arena({ npc: { tracking: 3 } });
    player.pos = { x: GRAIN.x - 3, y: GRAIN.y };
    npc.pos = { x: GRAIN.x + 3, y: GRAIN.y };
    walk(s, 24);
    expect(inCover(map, player.pos)).toBe(true);
    expect(hiddenTribute(map, npc, player, s)).toBe(true);
    expect(visibleFootprints(map, s, npc).length).toBeGreaterThan(0);
  });

  it("can't be seen across into or out of a cave", () => {
    const { s, player, npc } = arena({ npc: { tracking: 5 } });
    player.pos = { ...cave.spot };
    npc.pos = { x: OPEN.x, y: OPEN.y };
    for (let i = 0; i < 12; i++) {
      player.moving = true;
      s.tick++;
      updateFootprints(map, s);
    }
    expect(s.footprints!.some((f) => spaceAt(map, f) === cave.space)).toBe(true);
    expect(visibleFootprints(map, s, npc)).toHaveLength(0);
  });

  it("let a computer tracker follow the trail to prey it can't see", () => {
    const run = (tracking: number) => {
      const { s, player, npc } = arena({ npc: { tracking } });
      npc.melee = "sword";
      npc.pos = { x: OPEN.x - 4, y: OPEN.y };
      player.pos = { x: OPEN.x, y: OPEN.y };
      walk(s, 45);
      npc.ai.thinkIn = 1;
      npc.ai.goalKind = "wander";
      // Out of sight now: far beyond vision.
      expect(Math.hypot(player.pos.x - npc.pos.x, player.pos.y - npc.pos.y)).toBeGreaterThan(9);
      stepArena(map, s);
      return npc;
    };
    const tracker = run(3);
    expect(tracker.ai.goalKind).toBe("track");
    expect(tracker.ai.goal!.x).toBeGreaterThan(OPEN.x + 4);
    expect(run(0).ai.goalKind).not.toBe("track");
  });
});

describe("camouflage", () => {
  it("cuts the spotting range by 12% of vision per star, and changes nothing at 0", () => {
    expect(CAMO_RANGE_PER_STAR).toBe(0.12);
    const at = (c: number, v: number) => spotRange({ pos: OPEN, skills: { camouflage: c } }, v);
    expect([0, 1, 2, 3, 4, 5].map((c) => +at(c, 9).toFixed(2))).toEqual([9, 7.92, 6.84, 5.76, 4.68, 3.6]);
    expect([0, 5].map((c) => +at(c, 5).toFixed(2))).toEqual([5, 2]);
    expect(spotRange({ pos: OPEN, skills: {} }, 9)).toBe(9);
  });

  it("hides a camouflaged tribute in the open beyond that range, for computer tributes and the player alike", () => {
    const viewer = { pos: { ...OPEN } };
    const at = (d: number, camouflage: number) => perceives(map, viewer, { pos: { x: OPEN.x + d, y: OPEN.y }, skills: { camouflage } }, 9);
    expect(at(8, 0)).toBe(true);
    expect(at(8, 3)).toBe(false);
    expect(at(5, 3)).toBe(true);
    expect(at(4, 5)).toBe(false);
    expect(at(3, 5)).toBe(true);
  });

  it("in cover: up to 3 stars keeps the 8-tile rule, 4 and 5 are seen only from the 4 tiles beside them", () => {
    const target = (camouflage: number) => ({ pos: { ...GRAIN }, skills: { camouflage } });
    const diagonal = { pos: { x: GRAIN.x + 1, y: GRAIN.y + 1 } };
    const beside = { pos: { x: GRAIN.x + 1, y: GRAIN.y } };
    for (const c of [0, 1, 2, 3]) expect(hiddenTribute(map, diagonal, target(c))).toBe(false);
    for (const c of [4, 5]) {
      expect(hiddenTribute(map, diagonal, target(c))).toBe(true);
      expect(hiddenTribute(map, beside, target(c))).toBe(false);
    }
    expect(hiddenTribute(map, { pos: { x: GRAIN.x + 2, y: GRAIN.y } }, target(0))).toBe(true);
  });

  it("keeps computer tributes from spotting a well-camouflaged player until they're close", () => {
    const spotted = (camouflage: number, d: number) => {
      const { s, player, npc } = arena({ player: { camouflage } });
      npc.melee = "sword";
      npc.pos = { x: OPEN.x, y: OPEN.y };
      player.pos = { x: OPEN.x + d, y: OPEN.y };
      npc.ai.thinkIn = 1;
      stepArena(map, s);
      return npc.ai.targetId === "player";
    };
    expect(spotted(0, 6)).toBe(true);
    expect(spotted(5, 6)).toBe(false);
    expect(spotted(5, 3)).toBe(true);
  });

  it("has one firelight hook that exposes nobody until campfires land", () => {
    const { s } = arena();
    expect(exposedByFirelight(s, OPEN)).toBe(false);
    expect(tileAt(map, OPEN.x, OPEN.y)).not.toBe(Tile.Tree);
  });
});

describe("determinism", () => {
  it("replays identically with footprints, trackers, and camouflage", () => {
    const run = () => {
      const { s, npc } = arena({ player: { camouflage: 3 }, npc: { tracking: 4 } });
      npc.melee = "sword";
      npc.ai.thinkIn = 1;
      for (let i = 0; i < 800; i++) stepArena(map, s, { move: { x: Math.sin(i / 50), y: Math.cos(i / 70) } });
      return s;
    };
    expect(run()).toEqual(run());
  });
});
