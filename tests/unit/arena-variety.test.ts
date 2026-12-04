import { describe, expect, it } from "vitest";
import { ARENAS, type ArenaListing, drawArena } from "@/content/arenas";
import { arenaMapFor } from "@/game/arenas/layout";
import { generateRoster } from "@/game/rules/roster";
import { rollNewTribute } from "@/game/rules/new-tribute";
import { aliveCount, type ArenaMap, createArena, type Entrant, generateArena, stepArena, Tile, tileAt, walkableAt } from "@/game/sim/arena";
import { Rng } from "@/game/sim/rng";

const BUILT = ARENAS.filter((a) => a.built);
const SEEDS = [1, 2, 3, 74, 999, 123456, 0x7ffffffe];
const spec = (a: ArenaListing) => ({ id: a.id, gamesNumber: a.gamesNumber, biome: a.biome! });

function reachableFromPlain(map: ArenaMap) {
  const seen = new Uint8Array(map.width * map.height);
  const start = Math.floor(map.plates[0].y) * map.width + Math.floor(map.plates[0].x);
  const queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % map.width;
    const y = Math.floor(i / map.width);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = (y + dy) * map.width + x + dx;
      if (!seen[n] && walkableAt(map, x + dx + 0.5, y + dy + 0.5)) {
        seen[n] = 1;
        queue.push(n);
      }
    }
  }
  return seen;
}

function entrants(seed: number): Entrant[] {
  const roster = generateRoster(seed, { district: 12, gender: "female" });
  return [
    { id: "player", name: "Wren", district: 12, isPlayer: false, age: 15, build: "average", skills: { archery: 2 } },
    ...roster.map((r) => ({ id: r.id, name: r.name, district: r.district, isPlayer: false, age: r.age, build: r.appearance.build, skills: r.skills })),
  ];
}

describe("built arenas", () => {
  it("has the 74th and at least four more, each with a biome", () => {
    expect(BUILT.map((a) => a.id)).toContain("g74-forest");
    expect(BUILT.length).toBeGreaterThanOrEqual(5);
    for (const a of BUILT) expect(a.biome).toBeTruthy();
    expect(new Set(BUILT.map((a) => a.biome)).size).toBe(BUILT.length);
  });
});

describe("seeded layouts", () => {
  it("lays out the same arena from the same seed", () => {
    for (const a of BUILT) expect(generateArena(spec(a), 42)).toEqual(generateArena(spec(a), 42));
    expect(arenaMapFor(74, 5150)).toEqual(arenaMapFor(74, 5150));
  });

  it("gives every Games a different map, including the 74th", () => {
    for (const a of BUILT) {
      const maps = SEEDS.map((s) => generateArena(spec(a), s));
      for (let i = 1; i < maps.length; i++) expect(maps[i].tiles).not.toEqual(maps[0].tiles);
      const lakes = new Set(maps.map((m) => JSON.stringify(m.landmarks.find((l) => l.id === "lake")!.pos)));
      expect(lakes.size).toBeGreaterThan(SEEDS.length / 2);
    }
    expect(arenaMapFor(74, 1).tiles).not.toEqual(arenaMapFor(74, 2).tiles);
  });

  it("keeps the Cornucopia, the plain, and the plates in the middle every time", () => {
    for (const a of BUILT) {
      for (const s of SEEDS) {
        const map = generateArena(spec(a), s);
        expect(map.center).toEqual({ x: 48, y: 36 });
        expect(tileAt(map, map.center.x, map.center.y - 3)).toBe(Tile.Cornucopia);
        expect(map.rooms[0]).toMatchObject({ space: 1, kind: "cornucopia" });
        expect(map.rooms.filter((r) => r.kind === "cave").length).toBeGreaterThanOrEqual(1);
        expect(map.plates).toHaveLength(24);
        for (const p of map.plates) {
          expect(tileAt(map, p.x, p.y)).toBe(Tile.Plate);
          expect(map.cover[Math.floor(p.y) * map.width + Math.floor(p.x)]).toBe(0);
        }
        for (let y = 0; y < map.height; y++) {
          for (let x = 0; x < map.width; x++) {
            const d = Math.hypot(x + 0.5 - map.center.x, y + 0.5 - map.center.y);
            const t = tileAt(map, x, y);
            if (d < 12 && t !== Tile.Cornucopia) expect(walkableAt(map, x + 0.5, y + 0.5)).toBe(true);
          }
        }
      }
    }
  });

  it("labels its landmarks on the terrain they name, from the generated data", () => {
    for (const a of BUILT) {
      for (const s of SEEDS) {
        const map = generateArena(spec(a), s);
        const at = Object.fromEntries(map.landmarks.map((l) => [l.id, l]));
        expect(map.landmarks[0].label).toBe("Cornucopia");
        for (const l of map.landmarks) expect(l.label.length).toBeGreaterThan(0);
        expect(tileAt(map, at.lake.pos.x, at.lake.pos.y)).toBe(Tile.Water);
        expect(tileAt(map, at["grain-field"].pos.x, at["grain-field"].pos.y)).toBe(Tile.Wheat);
        expect(tileAt(map, at.cave.pos.x, at.cave.pos.y)).toBe(Tile.Cave);
        if (at.stream) expect(tileAt(map, at.stream.pos.x, at.stream.pos.y)).toBe(Tile.Water);
        expect(at.forest).toBeTruthy();
      }
    }
    for (const s of SEEDS) expect(arenaMapFor(74, s).landmarks.map((l) => l.label)).toEqual(["Cornucopia", "Forest", "Lake", "Stream", "Grain field", "Cave"]);
  });

  it("can reach every open tile, the water, the field, and the cave from the plates", () => {
    for (const a of BUILT) {
      for (const s of SEEDS) {
        const map = generateArena(spec(a), s);
        const seen = reachableFromPlain(map);
        for (let i = 0; i < map.tiles.length; i++) {
          if (walkableAt(map, (i % map.width) + 0.5, Math.floor(i / map.width) + 0.5)) expect(seen[i]).toBe(1);
        }
        expect(map.shore.length).toBeGreaterThan(5);
      }
    }
  });

  it("marks hiding cover in every arena: its field and tall plants, nothing else", () => {
    for (const a of BUILT) {
      for (const s of SEEDS) {
        const map = generateArena(spec(a), s);
        let patches = 0;
        for (let i = 0; i < map.tiles.length; i++) {
          if (map.tiles[i] === Tile.TallGrass) patches++;
          expect(map.cover[i] === 1).toBe(map.tiles[i] === Tile.Wheat || map.tiles[i] === Tile.TallGrass);
        }
        expect(patches).toBeGreaterThan(10);
      }
    }
  });

  it("replays a Games identically from its stored Games number and seed", () => {
    for (const a of BUILT) {
      const run = () => {
        const map = arenaMapFor(a.gamesNumber, 777);
        const s = createArena(map, 777, entrants(777));
        for (let i = 0; i < 900; i++) stepArena(map, s);
        return s;
      };
      expect(run()).toEqual(run());
    }
  });

  it("plays every new arena out to one victor inside 30 minutes", () => {
    for (const a of BUILT.filter((b) => b.id !== "g74-forest")) {
      const map = arenaMapFor(a.gamesNumber, 31);
      const s = createArena(map, 31, entrants(31));
      while (s.phase !== "over" && s.tick < 36_000) stepArena(map, s);
      expect(s.phase).toBe("over");
      expect(aliveCount(s)).toBe(1);
    }
  }, 120_000);
});

describe("drawing the arena", () => {
  const all = (opts: Parameters<typeof drawArena>[1], list?: readonly ArenaListing[]) => {
    const seen = new Set<string>();
    const rng = new Rng(9);
    for (let i = 0; i < 400; i++) seen.add(drawArena(rng, opts, list).id);
    return seen;
  };

  it("draws from every built arena with no victors-only arena for a new tribute", () => {
    expect(all({})).toEqual(new Set(BUILT.filter((a) => !a.victorsOnly).map((a) => a.id)));
  });

  it("only gives the 75th to a victor re-entering the Games", () => {
    const list = ARENAS.map((a) => (a.id === "g75-clock" ? { ...a, built: true, biome: "swamp" as const } : a));
    expect(all({}, list).has("g75-clock")).toBe(false);
    expect(all({ victor: true }, list).has("g75-clock")).toBe(true);
  });

  it("never repeats the player's last arena back to back", () => {
    for (const last of BUILT) expect(all({ lastArenaId: last.id }).has(last.id)).toBe(false);
    const one = [ARENAS.find((a) => a.id === "g74-forest")!];
    expect(drawArena(new Rng(1), { lastArenaId: "g74-forest" }, one).id).toBe("g74-forest");
  });

  it("is used for new tributes, with their last arena excluded", () => {
    for (let seed = 1; seed < 200; seed++) {
      const { arena } = rollNewTribute(seed, [10, 11, 12], { lastArenaId: "g74-forest" });
      expect(arena.built).toBe(true);
      expect(arena.id).not.toBe("g74-forest");
    }
  });
});
