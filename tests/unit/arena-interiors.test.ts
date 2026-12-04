import { describe, expect, it } from "vitest";
import { ARENAS } from "@/content/arenas";
import {
  canSee,
  COUNTDOWN_TICKS,
  createArena,
  type Entrant,
  generate74thArena,
  generateArena,
  hiddenFrom,
  MEDICINE_HEAL,
  roomAt,
  spaceAt,
  stepArena,
  Tile,
  tileAt,
} from "@/game/sim/arena";

const map = generate74thArena();
const horn = map.rooms.find((r) => r.kind === "cornucopia")!;
const cave = map.rooms.find((r) => r.kind === "cave")!;
const MOUTH_OUT = { x: map.center.x + 0.5, y: map.center.y + 1.5 };
const IN_HORN = { x: map.center.x - 0.5, y: map.center.y - 1.5 };

function two(): Entrant[] {
  return [
    { id: "player", name: "Wren", district: 12, isPlayer: true, age: 15, build: "average", skills: { archery: 5 } },
    { id: "npc", name: "Rue", district: 11, isPlayer: false, age: 12, build: "slight", skills: {}, personality: "loner" },
  ];
}

function running(entrants = two()) {
  const s = createArena(map, 8, entrants);
  s.phase = "running";
  s.tick = COUNTDOWN_TICKS + 120 * 20;
  s.items = [];
  const [player, npc] = s.tributes;
  return { s, player, npc };
}

describe("interiors in the map data", () => {
  it("gives every built arena a walk-in horn and at least one cave, for any seed", () => {
    for (const a of ARENAS.filter((x) => x.built)) {
      for (const seed of [1, 7, 74, 4242]) {
        const m = generateArena({ id: a.id, gamesNumber: a.gamesNumber, biome: a.biome! }, seed);
        expect(m.rooms[0].kind).toBe("cornucopia");
        expect(m.rooms.some((r) => r.kind === "cave")).toBe(true);
        for (let i = 0; i < m.spaces.length; i++) if (m.spaces[i]) expect(m.tiles[i]).toBe(Tile.Cave);
        for (const r of m.rooms) expect(spaceAt(m, r.spot)).toBe(r.space);
        const caveLabel = m.landmarks.find((l) => l.id === "cave")!;
        expect(roomAt(m, caveLabel.pos)?.kind).toBe("cave");
        expect(roomAt(m, m.landmarks[0].pos)?.kind).toBe("cornucopia");
      }
    }
  });

  it("opens the horn to the south through its mouth and walls in the rest", () => {
    expect(spaceAt(map, IN_HORN)).toBe(horn.space);
    expect(spaceAt(map, { x: map.center.x + 0.5, y: map.center.y + 0.5 })).toBe(horn.space);
    expect(spaceAt(map, MOUTH_OUT)).toBe(0);
    expect(tileAt(map, map.center.x - 2.5, map.center.y + 0.5)).toBe(Tile.Cornucopia);
    expect(tileAt(map, map.center.x + 0.5, map.center.y - 2.5)).toBe(Tile.Cornucopia);
  });
});

describe("seeing in and out of interiors", () => {
  it("hides anyone inside from everyone outside, even right at the mouth", () => {
    expect(hiddenFrom(map, MOUTH_OUT, { x: map.center.x + 0.5, y: map.center.y + 0.5 })).toBe(true);
    expect(hiddenFrom(map, { x: map.center.x + 0.5, y: map.center.y + 0.5 }, MOUTH_OUT)).toBe(true);
    expect(canSee(map, MOUTH_OUT, IN_HORN, 9)).toBe(false);
    expect(hiddenFrom(map, cave.spot, MOUTH_OUT)).toBe(true);
  });

  it("lets tributes in the same space see each other", () => {
    expect(canSee(map, IN_HORN, { x: IN_HORN.x + 1, y: IN_HORN.y + 1 }, 9)).toBe(true);
    expect(hiddenFrom(map, cave.spot, cave.spot)).toBe(false);
  });

  it("keeps the horn and a cave apart: each is its own space", () => {
    expect(hiddenFrom(map, IN_HORN, cave.spot)).toBe(true);
  });

  it("doesn't let a computer tribute outside sense or target someone inside", () => {
    const { s, player, npc } = running();
    npc.ai.personality = "career";
    npc.melee = "sword";
    npc.pos = { x: MOUTH_OUT.x, y: MOUTH_OUT.y + 2 };
    player.pos = { ...IN_HORN };
    npc.ai.thinkIn = 1;
    stepArena(map, s);
    expect(npc.ai.targetId).toBeUndefined();
    player.pos = { x: MOUTH_OUT.x, y: MOUTH_OUT.y + 1 };
    npc.ai.thinkIn = 1;
    stepArena(map, s);
    expect(npc.ai.targetId).toBe("player");
  });
});

describe("arrows at the boundary", () => {
  const shootAt = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const { s, player, npc } = running();
    Object.assign(player, { pos: { ...from }, hasBow: true, arrows: 3, equipped: "bow" });
    npc.pos = { ...to };
    npc.ai.thinkIn = 999;
    const aim = Math.atan2(to.y - from.y, to.x - from.x);
    stepArena(map, s, { aim, attack: true });
    for (let i = 0; i < 30; i++) stepArena(map, s, { aim });
    return npc.hp;
  };

  it("stops an arrow shot from outside into the horn", () => {
    expect(shootAt({ x: map.center.x + 0.5, y: map.center.y + 4.5 }, { x: map.center.x + 0.5, y: map.center.y - 0.5 })).toBe(100);
  });

  it("stops an arrow shot from inside out through the mouth", () => {
    expect(shootAt({ x: map.center.x + 0.5, y: map.center.y - 0.5 }, { x: map.center.x + 0.5, y: map.center.y + 4.5 })).toBe(100);
  });

  it("still hits within the same space, inside or out", () => {
    expect(shootAt({ x: map.center.x - 1.5, y: map.center.y - 0.5 }, { x: map.center.x + 1.5, y: map.center.y - 0.5 })).toBeLessThan(100);
    expect(shootAt({ x: map.center.x + 0.5, y: map.center.y + 6.5 }, { x: map.center.x + 0.5, y: map.center.y + 2.5 })).toBeLessThan(100);
  });
});

describe("medicine kits", () => {
  it("places four kits at and around the Cornucopia, at least one inside the horn, seeded per Games", () => {
    const kits = (seed: number) => createArena(map, seed, two()).items.filter((i) => i.kind === "medicine");
    for (const seed of [1, 2, 3, 99]) {
      const k = kits(seed);
      expect(k).toHaveLength(4);
      expect(k.some((i) => spaceAt(map, i.pos) === horn.space)).toBe(true);
      for (const i of k) expect(Math.hypot(i.pos.x - map.center.x, i.pos.y - map.center.y)).toBeLessThan(7);
    }
    expect(kits(1)).toEqual(kits(1));
    expect(kits(1).map((i) => i.pos)).not.toEqual(kits(2).map((i) => i.pos));
  });

  it("lets the player carry a kit and use it to heal", () => {
    const { s, player } = running();
    s.items.push({ id: 500, kind: "medicine", pos: { ...player.pos }, amount: 1 });
    stepArena(map, s, { interact: true });
    expect(player.medicine).toBe(1);
    stepArena(map, s, { heal: true });
    expect(s.events.some((e) => e.type === "message" && e.text === "You're not hurt.")).toBe(true);
    expect(player.medicine).toBe(1);
    player.hp = 30;
    stepArena(map, s, { heal: true });
    expect(player.hp).toBeCloseTo(30 + MEDICINE_HEAL, 0);
    expect(player.medicine).toBe(0);
    player.hp = 90;
    player.medicine = 1;
    stepArena(map, s, { heal: true });
    expect(player.hp).toBe(100);
    stepArena(map, s, { heal: true });
    expect(s.events.some((e) => e.type === "message" && e.text === "You have no medicine.")).toBe(true);
  });

  it("has computer tributes pick kits up and use them when hurt", () => {
    const { s, npc } = running();
    npc.ai.thinkIn = 999;
    s.items.push({ id: 501, kind: "medicine", pos: { ...npc.pos }, amount: 1 });
    stepArena(map, s);
    expect(npc.medicine).toBe(1);
    npc.hp = 35;
    npc.ai.thinkIn = 1;
    stepArena(map, s);
    expect(npc.hp).toBeGreaterThanOrEqual(35 + MEDICINE_HEAL - 1);
    expect(npc.medicine).toBe(0);
  });

  it("drops carried kits when a tribute falls", () => {
    const { s, npc } = running();
    npc.medicine = 2;
    npc.hp = 0.01;
    npc.thirst = 0;
    stepArena(map, s);
    expect(npc.alive).toBe(false);
    expect(s.items.find((i) => i.kind === "medicine")?.amount).toBe(2);
  });
});

describe("computer tributes use caves", () => {
  it("heads for a cave to rest when hurt with no medicine, then stays hidden inside", () => {
    const { s, player, npc } = running();
    player.pos = { x: map.center.x + 0.5, y: map.center.y + 16.5 };
    npc.pos = { x: map.center.x + 0.5, y: map.center.y + 5.5 };
    npc.hp = 35;
    npc.ai.thinkIn = 1;
    stepArena(map, s);
    expect(npc.ai.goalKind).toBe("rest");
    const goal = npc.ai.path[npc.ai.path.length - 1] ?? npc.ai.goal!;
    expect(roomAt(map, goal)?.kind).toBe("cave");

    npc.pos = { ...cave.spot };
    npc.ai.thinkIn = 1;
    stepArena(map, s);
    expect(npc.ai.goalKind).toBe("rest");
    expect(npc.ai.path).toHaveLength(0);
    expect(hiddenFrom(map, player.pos, npc.pos)).toBe(true);
    for (let i = 0; i < 200; i++) stepArena(map, s);
    expect(spaceAt(map, npc.pos)).toBe(cave.space);
    expect(npc.hp).toBeGreaterThan(35);
  });

  it("replays identically with tributes going in and out of interiors and healing", () => {
    const run = () => {
      const { s, player } = running(two());
      player.pos = { ...MOUTH_OUT };
      player.medicine = 2;
      player.hp = 40;
      for (let i = 0; i < 300; i++) stepArena(map, s, { move: { x: 0, y: i % 60 < 30 ? -1 : 1 }, heal: i === 100 });
      return s;
    };
    expect(run()).toEqual(run());
  });
});
