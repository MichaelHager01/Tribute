import { describe, expect, it } from "vitest";
import { arenaPreviewPlan, previewCameraAt } from "@/game/arenas/preview";
import { createArena, type Entrant, generate74thArena, stepArena, Tile, tileAt, type TileId } from "@/game/sim/arena";

const map = generate74thArena();
const T = 16;
const viewport = { width: 640, height: 480 };

const entrants: Entrant[] = Array.from({ length: 24 }, (_, i) => ({
  id: i === 5 ? "player" : `ai-${i}`,
  name: `T${i}`,
  district: (i % 12) + 1,
  isPlayer: i === 5,
  age: 16,
  build: "average",
  skills: {},
}));

function share(pos: { x: number; y: number }, tile: TileId, r: number) {
  let hit = 0;
  let all = 0;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++, all++) if (tileAt(map, pos.x + dx, pos.y + dy) === tile) hit++;
  return hit / all;
}

describe("74th arena landmarks", () => {
  it("labels the canon landmarks", () => {
    expect(map.landmarks.map((l) => l.label)).toEqual(["Cornucopia", "Forest", "Lake", "Stream", "Grain field", "Cave"]);
  });

  it("puts each label on the terrain it names", () => {
    const at = Object.fromEntries(map.landmarks.map((l) => [l.id, l.pos]));
    expect(tileAt(map, at.cornucopia.x, at.cornucopia.y)).toBe(Tile.Cornucopia);
    expect(share(at.forest, Tile.Tree, 3)).toBeGreaterThan(0.8);
    expect(share(at.lake, Tile.Water, 3)).toBe(1);
    expect(share(at.stream, Tile.Water, 1)).toBeGreaterThan(0.2);
    expect(share(at["grain-field"], Tile.Wheat, 3)).toBe(1);
    expect(tileAt(map, at.cave.x, at.cave.y)).toBe(Tile.Cave);
  });
});

describe("arena preview plan", () => {
  const state = createArena(map, 11, entrants);
  const player = state.tributes.find((t) => t.isPlayer)!;
  const plan = arenaPreviewPlan(map, player.pos, viewport, T, 2);

  it("starts with the whole arena in view", () => {
    expect(map.width * T * plan.overview.zoom).toBeLessThanOrEqual(viewport.width + 1e-9);
    expect(map.height * T * plan.overview.zoom).toBeLessThanOrEqual(viewport.height + 1e-9);
    expect(Math.max(map.width * T * plan.overview.zoom - viewport.width, map.height * T * plan.overview.zoom - viewport.height)).toBeCloseTo(0);
    expect(plan.landmarks).toHaveLength(map.landmarks.length);
  });

  it("ends on the player's own launch plate at play zoom", () => {
    expect(map.plates).toContainEqual(player.pos);
    expect(previewCameraAt(plan, 0)).toEqual(plan.overview);
    const end = previewCameraAt(plan, 1);
    expect(end.zoom).toBeCloseTo(2);
    expect(end.center.x).toBeCloseTo(player.pos.x * T);
    expect(end.center.y).toBeCloseTo(player.pos.y * T);
    let last = 0;
    for (let i = 0; i <= 20; i++) {
      const z = previewCameraAt(plan, i / 20).zoom;
      expect(z).toBeGreaterThanOrEqual(last);
      last = z;
    }
  });

  it("does not touch the simulation, so the Games plays out the same with or without it", () => {
    const run = (withPreview: boolean) => {
      const s = createArena(map, 11, entrants);
      if (withPreview) arenaPreviewPlan(map, s.tributes.find((t) => t.isPlayer)!.pos, viewport, T, 2);
      expect(s.tick).toBe(0);
      for (let i = 0; i < 600; i++) stepArena(map, s);
      return s;
    };
    expect(run(true)).toEqual(run(false));
  });
});
