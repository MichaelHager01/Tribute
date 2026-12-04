import { describe, expect, it } from "vitest";
import { ARENAS } from "@/content/arenas";
import {
  CLIMB_DOWN_SECONDS,
  CLIMB_UP_SECONDS,
  climbTicks,
  COUNTDOWN_TICKS,
  createArena,
  type Entrant,
  FALL_CHANCE,
  generate74thArena,
  generateArena,
  hiddenTribute,
  inCover,
  isClimbableTree,
  isInTree,
  perceives,
  spaceAt,
  stepArena,
  Tile,
  tileAt,
  treeInReach,
  treeOf,
  walkableAt,
} from "@/game/sim/arena";

const map = generate74thArena();

/** A climbable tree with open, uncovered ground on its south side and a clear lane running south. */
function findTree() {
  for (let y = 4; y < map.height - 12; y++) {
    for (let x = 4; x < map.width - 4; x++) {
      if (!isClimbableTree(map, x, y)) continue;
      const lane = Array.from({ length: 7 }, (_, i) => ({ x: x + 0.5, y: y + 1.5 + i }));
      if (lane.every((p) => tileAt(map, p.x, p.y) === Tile.Grass && !inCover(map, p) && spaceAt(map, p) === 0)) {
        if (treeInReach(map, lane[0])?.x === x && treeInReach(map, lane[0])?.y === y) return { tree: { x, y }, lane };
      }
    }
  }
  throw new Error("no tree with an open lane");
}
const { tree, lane } = findTree();
const BASE = lane[0];

function tribute(id: string, isPlayer: boolean, climbing: number, extra: Partial<Entrant> = {}): Entrant {
  return { id, name: id, district: 7, isPlayer, age: 16, build: "average", skills: { climbing, sword: 3, archery: 4 }, personality: "loner", ...extra };
}

function setup(playerClimbing = 3, others: Entrant[] = [tribute("npc", false, 0)]) {
  const s = createArena(map, 5, [tribute("player", true, playerClimbing), ...others]);
  s.phase = "running";
  s.tick = COUNTDOWN_TICKS + 120 * 20;
  s.items = [];
  for (const t of s.tributes) {
    t.pos = { ...lane[6] };
    t.ai.thinkIn = 999;
  }
  const [player, npc] = s.tributes;
  player.pos = { ...BASE };
  return { s, player, npc };
}

function climbUp(s: ReturnType<typeof setup>["s"]) {
  stepArena(map, s, { climb: true });
  for (let i = 0; i < 200 && !isInTree(s.tributes[0]); i++) stepArena(map, s);
}

describe("climbable trees", () => {
  it("takes longer at 0 climbing and is quick at 5, up and down", () => {
    expect(CLIMB_UP_SECONDS).toEqual([4, 3.2, 2.5, 1.8, 1.2, 0.6]);
    expect(CLIMB_DOWN_SECONDS).toEqual([2.5, 2, 1.6, 1.2, 0.8, 0.4]);
    for (let l = 1; l <= 5; l++) {
      expect(climbTicks(l, "up")).toBeLessThan(climbTicks(l - 1, "up"));
      expect(climbTicks(l, "down")).toBeLessThan(climbTicks(l - 1, "down"));
    }
    expect(climbTicks(0, "up")).toBe(80);
    expect(climbTicks(5, "up")).toBe(12);
  });

  it("are real trees only: woods, pines, cypress and jungle, never cacti, buildings, or the arena's edge", () => {
    for (const a of ARENAS.filter((x) => x.built)) {
      const m = generateArena({ id: a.id, gamesNumber: a.gamesNumber, biome: a.biome! }, 9);
      let climbable = 0;
      for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (isClimbableTree(m, x, y)) climbable++;
      if (a.biome === "desert" || a.biome === "city") expect(climbable).toBe(0);
      else expect(climbable).toBeGreaterThan(100);
      expect(isClimbableTree(m, 0, 0)).toBe(false);
      expect(isClimbableTree(m, 1, 20)).toBe(false);
    }
  });

  it("lets the player climb with a key, sit at the top, and climb down, taking the skill's time each way", () => {
    const { s, player } = setup(3);
    stepArena(map, s, { climb: true });
    expect(player.tree).toMatchObject({ phase: "up", x: tree.x, y: tree.y });
    let ticks = 1;
    while (!isInTree(player)) {
      stepArena(map, s, { move: { x: 0, y: 1 }, attack: true });
      ticks++;
    }
    // One tick to grab the trunk, then the climb itself.
    expect(ticks).toBe(climbTicks(3, "up") + 1);
    expect(player.pos).toEqual({ x: tree.x + 0.5, y: tree.y + 0.5 });
    expect(treeOf(player)).toEqual(tree);
    stepArena(map, s, { move: { x: 0, y: 1 } });
    expect(player.pos).toEqual({ x: tree.x + 0.5, y: tree.y + 0.5 });

    stepArena(map, s, { climb: true });
    expect(player.tree?.phase).toBe("down");
    ticks = 1;
    while (player.tree) {
      stepArena(map, s);
      ticks++;
    }
    expect(ticks).toBe(climbTicks(3, "down") + 1);
    expect(player.pos).toEqual(BASE);
  });

  it("needs a tree in reach", () => {
    const { s, player } = setup();
    player.pos = { ...lane[4] };
    stepArena(map, s, { climb: true });
    expect(player.tree).toBeUndefined();
    expect(s.events.some((e) => e.type === "message" && e.text.includes("no tree"))).toBe(true);
  });
});

describe("falling", () => {
  const attempt = (climbing: number, rngState: number, hp = 100) => {
    const { s, player } = setup(climbing);
    player.hp = hp;
    s.rngState = rngState;
    climbUp(s);
    const upFell = !isInTree(player);
    return { s, player, upFell };
  };

  it(`only happens to tributes with no climbing skill, about ${FALL_CHANCE * 100}% of climbs`, () => {
    let falls = 0;
    for (let i = 1; i <= 300; i++) {
      for (const skilled of [1, 3, 5]) expect(attempt(skilled, i).upFell).toBe(false);
      const { player, upFell } = attempt(0, i);
      if (upFell) {
        falls++;
        expect(player.hp).toBeGreaterThanOrEqual(50);
        expect(player.hp).toBeLessThan(55);
        expect(player.tree).toBeUndefined();
        expect(player.pos).toEqual(BASE);
      }
    }
    expect(falls / 300).toBeGreaterThan(0.12);
    expect(falls / 300).toBeLessThan(0.28);
  });

  it("can happen on the way down too, and kills a hurt tribute", () => {
    let downFalls = 0;
    for (let i = 1; i <= 200; i++) {
      const { s, player, upFell } = attempt(0, i);
      if (upFell) continue;
      stepArena(map, s, { climb: true });
      while (player.tree) stepArena(map, s);
      if (player.hp < 60) downFalls++;
    }
    expect(downFalls).toBeGreaterThan(10);
    for (let i = 1; i <= 100; i++) {
      const { player, upFell } = attempt(0, i, 40);
      if (!upFell) continue;
      expect(player.alive).toBe(false);
      expect(player.causeOfDeath).toBe("Fell from a tree");
      return;
    }
    throw new Error("no fall in 100 tries");
  });
});

describe("seeing and fighting up a tree", () => {
  it("hides a tribute at the top from everyone but those right below and those in the same tree", () => {
    const { s, player, npc } = setup();
    climbUp(s);
    for (const [pos, seen] of [
      [lane[0], true],
      [{ x: tree.x - 0.5, y: tree.y + 1.5 }, true],
      [lane[2], false],
      [lane[5], false],
    ] as const) {
      npc.pos = { ...pos };
      expect(hiddenTribute(map, npc, player)).toBe(!seen);
    }
    npc.tree = { x: tree.x, y: tree.y, phase: "top", left: 0, total: 1, base: { ...lane[1] } };
    npc.pos = { x: tree.x + 0.5, y: tree.y + 0.5 };
    expect(hiddenTribute(map, npc, player)).toBe(false);
  });

  it("lets the tribute at the top see out normally, over the trees", () => {
    const { s, player, npc } = setup();
    climbUp(s);
    npc.pos = { ...lane[5] };
    expect(perceives(map, player, npc, 9)).toBe(true);
    expect(perceives(map, npc, player, 9)).toBe(false);
  });

  it("allows only ranged attacks from below, and melee only within the same tree", () => {
    const melee = (inSameTree: boolean) => {
      const { s, player, npc } = setup(3, [tribute("npc", false, 0)]);
      climbUp(s);
      npc.melee = "sword";
      npc.pos = inSameTree ? { x: tree.x + 0.5, y: tree.y + 0.5 } : { ...BASE };
      if (inSameTree) npc.tree = { x: tree.x, y: tree.y, phase: "top", left: 0, total: 1, base: { ...lane[1] } };
      npc.ai.targetId = "player";
      npc.angle = -Math.PI / 2;
      for (let i = 0; i < 40; i++) stepArena(map, s);
      return player.hp;
    };
    expect(melee(false)).toBe(100);
    expect(melee(true)).toBeLessThan(100);

    const shotFrom = (pos: { x: number; y: number }) => {
      const { s, player, npc } = setup(3, [tribute("npc", false, 0)]);
      climbUp(s);
      Object.assign(npc, { pos: { ...pos }, hasBow: true, arrows: 10, equipped: "bow" });
      npc.ai.targetId = "player";
      for (let i = 0; i < 60; i++) stepArena(map, s);
      return player.hp;
    };
    expect(shotFrom(lane[0])).toBeLessThan(100);
    expect(shotFrom(lane[5])).toBe(100);
  });

  it("lets the tribute up top shoot anyone below", () => {
    const { s, player, npc } = setup(3);
    climbUp(s);
    Object.assign(player, { hasBow: true, arrows: 10, equipped: "bow" });
    npc.pos = { ...lane[4] };
    const aim = Math.atan2(npc.pos.y - player.pos.y, npc.pos.x - player.pos.x);
    for (let i = 0; i < 40; i++) stepArena(map, s, { aim, attack: i % 25 === 0 });
    expect(npc.hp).toBeLessThan(100);
  });

  it("drops a tribute who dies up a tree to the foot of it", () => {
    const { s, player } = setup(3);
    climbUp(s);
    player.hp = 0.01;
    player.thirst = 0;
    stepArena(map, s);
    expect(player.alive).toBe(false);
    expect(player.tree).toBeUndefined();
    expect(walkableAt(map, player.pos.x, player.pos.y)).toBe(true);
  });
});

describe("computer tributes and trees", () => {
  const hurtNextToTree = (climbing: number, rngState: number) => {
    const { s, player, npc } = setup(3, [tribute("npc", false, climbing, { personality: "survivalist" })]);
    npc.pos = { ...BASE };
    npc.hp = 25;
    player.pos = { ...lane[3] };
    player.melee = "sword";
    s.rngState = rngState;
    npc.ai.thinkIn = 1;
    stepArena(map, s);
    return npc;
  };

  it("escape up a tree when hurt and chased, if they can climb", () => {
    for (let i = 1; i <= 20; i++) expect(hurtNextToTree(2, i).tree?.phase).toBe("up");
  });

  it("rarely climb with no climbing skill", () => {
    let climbs = 0;
    for (let i = 1; i <= 200; i++) if (hurtNextToTree(0, i).tree) climbs++;
    expect(climbs).toBeGreaterThan(0);
    expect(climbs / 200).toBeLessThan(0.2);
  });

  it("wait below a treed tribute, climb after them if skilled, or shoot up with a bow", () => {
    const hunt = (climbing: number, bow: boolean) => {
      const { s, player, npc } = setup(3, [tribute("npc", false, climbing, { personality: "career", district: 2 })]);
      climbUp(s);
      Object.assign(npc, { pos: { ...lane[0] }, melee: "sword", ...(bow ? { hasBow: true, arrows: 5, equipped: "bow" } : {}) });
      npc.ai.thinkIn = 1;
      for (let i = 0; i < 30; i++) stepArena(map, s);
      return { s, npc, player };
    };
    const waiting = hunt(0, false);
    expect(waiting.npc.ai.targetId).toBe("player");
    expect(waiting.npc.tree).toBeUndefined();
    expect(Math.max(Math.abs(Math.floor(waiting.npc.pos.x) - tree.x), Math.abs(Math.floor(waiting.npc.pos.y) - tree.y))).toBeLessThanOrEqual(1);
    expect(waiting.player.hp).toBe(100);

    const climber = hunt(3, false);
    expect(climber.npc.tree).toMatchObject({ x: tree.x, y: tree.y });

    const archer = hunt(0, true);
    expect(archer.player.hp).toBeLessThan(100);
  });

  it("shoot down from the top at enemies below", () => {
    const { s, player, npc } = setup(3, [tribute("npc", false, 3, { personality: "loner" })]);
    player.pos = { ...lane[5] };
    npc.pos = { ...BASE };
    Object.assign(npc, { hasBow: true, arrows: 10 });
    npc.tree = { x: tree.x, y: tree.y, phase: "top", left: 0, total: 1, base: { ...BASE }, until: s.tick + 2000 };
    npc.pos = { x: tree.x + 0.5, y: tree.y + 0.5 };
    npc.ai.thinkIn = 1;
    for (let i = 0; i < 60; i++) stepArena(map, s);
    expect(isInTree(npc)).toBe(true);
    expect(player.hp).toBeLessThan(100);
  });

  it("replays identically with climbing, falls, and shooting from trees", () => {
    const run = () => {
      const { s } = setup(0, [tribute("npc", false, 2, { personality: "career", district: 2 }), tribute("npc2", false, 0)]);
      s.tributes[1].pos = { ...lane[2] };
      for (let i = 0; i < 600; i++) stepArena(map, s, { climb: i % 150 === 0, aim: Math.PI / 2, attack: i % 40 === 0 });
      return s;
    };
    expect(run()).toEqual(run());
  });
});
