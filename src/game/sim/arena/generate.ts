import { Rng } from "../rng";
import type { Vec2 } from "../state";
import { type BiomeId, BIOMES } from "./biomes";
import { type ArenaMap, isWalkable, type Landmark, type Room, Tile, type TileId } from "./map";

export type ArenaSpec = { id: string; gamesNumber: number; biome: BiomeId };

const WIDTH = 96;
const HEIGHT = 72;
/** Radius of the open plain around the Cornucopia that no feature may cover. */
const PLAIN = 14;

/**
 * Builds a fresh arena layout from a biome's rules and the Games seed. The Cornucopia, its plain,
 * and the ring of 24 plates are always in the middle; the forest, lake, stream, field, cave, and
 * cover patches move and reshape with the seed. Every walkable tile is reachable from the plain.
 */
export function generateArena(spec: ArenaSpec, seed: number): ArenaMap {
  const rules = BIOMES[spec.biome];
  const width = WIDTH;
  const height = HEIGHT;
  const rng = new Rng(seed);
  const tiles = new Uint8Array(width * height);
  const lakeMask = new Uint8Array(width * height);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  const set = (x: number, y: number, t: TileId) => {
    if (inside(x, y)) tiles[y * width + x] = t;
  };
  const get = (x: number, y: number): TileId => (inside(x, y) ? (tiles[y * width + x] as TileId) : Tile.Tree);
  const center = { x: 48, y: 36 };
  const dist = (x: number, y: number, c: Vec2, rx = 1, ry = 1) => Math.hypot((x - c.x) / rx, (y - c.y) / ry);
  const fromCenter = (x: number, y: number) => dist(x + 0.5, y + 0.5, center);
  const span = (r: readonly [number, number]) => rng.range(r[0], r[1]);
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

  /** Paints a rough-edged ellipse; the inner ~75% is always solid. */
  const blob = (c: Vec2, rx: number, ry: number, paint: (x: number, y: number) => void, rough = 0.15) => {
    const k = rng.int(2, 4);
    const p1 = rng.range(0, Math.PI * 2);
    const p2 = rng.range(0, Math.PI * 2);
    for (let y = Math.floor(c.y - ry * 1.3); y <= c.y + ry * 1.3; y++) {
      for (let x = Math.floor(c.x - rx * 1.3); x <= c.x + rx * 1.3; x++) {
        const a = Math.atan2((y + 0.5 - c.y) / ry, (x + 0.5 - c.x) / rx);
        const limit = 1 + rough * Math.sin(a * k + p1) + rough * 0.5 * Math.sin(a * (k + 3) + p2);
        if (dist(x + 0.5, y + 0.5, c, rx, ry) < limit) paint(x, y);
      }
    }
  };

  // 1. The tree layer: noisy woods smoothed into clumps, or a grid of city blocks.
  const t = rules.trees;
  if (t.mode === "noise") {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const d = fromCenter(x, y);
        set(x, y, rng.chance(d < PLAIN ? 0 : d < 20 ? t.inner : t.outer) ? Tile.Tree : Tile.Grass);
      }
    }
    for (let pass = 0; pass < t.passes; pass++) {
      const copy = tiles.slice();
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          if (fromCenter(x, y) < PLAIN + 1) continue;
          let n = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && copy[(y + dy) * width + x + dx] === Tile.Tree) n++;
          tiles[y * width + x] = n >= 5 ? Tile.Tree : n <= 3 ? Tile.Grass : copy[y * width + x];
        }
      }
    }
  } else {
    const ox = rng.int(0, t.block - 1);
    const oy = rng.int(0, t.block - 1);
    for (let by = -oy; by < height; by += t.block) {
      for (let bx = -ox; bx < width; bx += t.block) {
        if (rng.chance(0.12)) continue;
        const kind = rng.chance(t.rubble) ? Tile.Rock : Tile.Tree;
        const w = t.block - t.street - rng.int(0, 1);
        const h = t.block - t.street - rng.int(0, 1);
        for (let y = by + t.street; y < by + t.street + h; y++) for (let x = bx + t.street; x < bx + t.street + w; x++) if (fromCenter(x, y) >= PLAIN + 1) set(x, y, kind);
      }
    }
  }

  // 2. Spread the big features over six sectors around the plain, in a seeded order.
  const base = rng.range(0, Math.PI * 2);
  const sectors = Array.from({ length: 6 }, (_, i) => base + (i * Math.PI) / 3 + rng.range(-0.2, 0.2));
  for (let i = sectors.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [sectors[i], sectors[j]] = [sectors[j], sectors[i]];
  }
  const place = (angle: number, rx: number, ry: number, rMin = 24, rMax = 30): Vec2 => {
    const r = rng.range(rMin, rMax);
    const x = clamp(center.x + Math.cos(angle) * r * 1.35, rx + 4, width - rx - 5);
    const y = clamp(center.y + Math.sin(angle) * r, ry + 4, height - ry - 5);
    return { x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 };
  };

  const lrx = span(rules.lake.rx);
  const lry = span(rules.lake.ry);
  const lake = place(sectors[0], lrx, lry);
  blob(lake, lrx, lry, (x, y) => {
    set(x, y, Tile.Water);
    if (inside(x, y)) lakeMask[y * width + x] = 1;
  });
  const pools = rng.int(rules.lake.pools[0], rules.lake.pools[1]);
  for (let i = 0; i < pools; i++) {
    const r = span(rules.lake.poolSize);
    blob(place(sectors[3 + (i % 3)] + rng.range(-0.4, 0.4), r, r * 0.8, 20, 32), r, r * 0.8, (x, y) => set(x, y, Tile.Water), 0.25);
  }

  const frx = span(rules.field.rx);
  const fry = span(rules.field.ry);
  const field = place(sectors[1], frx, fry);
  blob(field, frx, fry, (x, y) => get(x, y) !== Tile.Water && set(x, y, Tile.Wheat));

  // A rocky outcrop with a cave, and a tunnel out of it facing the Cornucopia.
  const orx = rng.range(9, 11);
  const ory = rng.range(6, 8);
  const outcrop = place(sectors[2], orx, ory);
  blob(outcrop, orx, ory, (x, y) => get(x, y) !== Tile.Water && set(x, y, Tile.Rock), 0.12);
  blob(outcrop, rng.range(4, 5.5), rng.range(2.5, 3.2), (x, y) => set(x, y, Tile.Cave), 0.1);
  const toPlain = Math.atan2(center.y - outcrop.y, center.x - outcrop.x);
  const tunnel = { ...outcrop };
  for (let i = 0; i < 40; i++) {
    tunnel.x += Math.cos(toPlain) * 0.5;
    tunnel.y += Math.sin(toPlain) * 0.5;
    const tx = Math.floor(tunnel.x);
    const ty = Math.floor(tunnel.y);
    const tile = get(tx, ty);
    if (tile !== Tile.Rock && tile !== Tile.Cave) break;
    for (let w = -1; w <= 1; w++) {
      if (Math.abs(Math.cos(toPlain)) > Math.abs(Math.sin(toPlain))) set(tx, ty + w, Tile.Cave);
      else set(tx + w, ty, Tile.Cave);
    }
  }
  const caveExit = { x: tunnel.x + Math.cos(toPlain), y: tunnel.y + Math.sin(toPlain) };
  for (let y = Math.floor(caveExit.y) - 2; y <= caveExit.y + 2; y++) for (let x = Math.floor(caveExit.x) - 2; x <= caveExit.x + 2; x++) if (get(x, y) === Tile.Tree) set(x, y, Tile.Grass);

  // 3. A stream out of the lake, running round the arena rather than into the plain, with fords.
  const streamTiles: Vec2[] = [];
  if (rules.stream) {
    const out = Math.atan2(lake.y - center.y, lake.x - center.x);
    const turn = rng.chance(0.5) ? 1 : -1;
    let dir = out + turn * rng.range(0.9, 1.4);
    const p = { ...lake };
    let steps = 0;
    for (let i = 0; i < 260; i++) {
      p.x += Math.cos(dir);
      p.y += Math.sin(dir);
      if (p.x < 1 || p.y < 1 || p.x > width - 2 || p.y > height - 2) break;
      dir += rng.range(-0.22, 0.22);
      // Keep winding round the arena (mostly sideways, slowly outward) so it runs a good length.
      const away = Math.atan2(p.y - center.y, p.x - center.x);
      const off = turn * Math.atan2(Math.sin(dir - away), Math.cos(dir - away));
      if (off < 1.05) dir = away + turn * 1.05;
      else if (off > 1.45) dir = away + turn * 1.45;
      const tx = Math.floor(p.x);
      const ty = Math.floor(p.y);
      if (lakeMask[ty * width + tx]) continue;
      steps++;
      const horizontal = Math.abs(Math.cos(dir)) > Math.abs(Math.sin(dir));
      const cells = horizontal ? [[tx, ty], [tx, ty + 1]] : [[tx, ty], [tx + 1, ty]];
      const ford = steps % 13 === 7;
      for (const [cx, cy] of cells) {
        const tile = get(cx, cy);
        if (fromCenter(cx, cy) < PLAIN + 2 || tile === Tile.Wheat || tile === Tile.Rock || tile === Tile.Cave) continue;
        if (ford) {
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!lakeMask[(cy + dy) * width + cx + dx]) set(cx + dx, cy + dy, Tile.Grass);
        } else {
          set(cx, cy, Tile.Water);
          streamTiles.push({ x: cx + 0.5, y: cy + 0.5 });
        }
      }
    }
  }

  // 4. The plain, the Cornucopia (open end to the south), the 24 launch plates, and the border.
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (fromCenter(x, y) < PLAIN - 1) set(x, y, Tile.Grass);
  // The horn is a 6x4 shell of golden wall around a walk-in floor, open through its mouth.
  for (let y = center.y - 3; y <= center.y; y++) {
    for (let x = center.x - 3; x <= center.x + 2; x++) {
      const wall = y === center.y - 3 || x === center.x - 3 || x === center.x + 2 || (y === center.y && (x < center.x - 1 || x > center.x));
      set(x, y, wall ? Tile.Cornucopia : Tile.Cave);
    }
  }
  const plates: Vec2[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
    const p = { x: Math.floor(center.x + Math.cos(a) * 7) + 0.5, y: Math.floor(center.y + Math.sin(a) * 7) + 0.5 };
    set(Math.floor(p.x), Math.floor(p.y), Tile.Plate);
    plates.push(p);
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (x < 2 || y < 2 || x >= width - 2 || y >= height - 2) set(x, y, Tile.Tree);

  // 5. Make sure the lake shore, the field, and the cave can be reached; cut a trail where not.
  const start = (center.y + 3) * width + center.x;
  const reachable = () => {
    const seen = new Uint8Array(width * height);
    const queue = [start];
    seen[start] = 1;
    while (queue.length > 0) {
      const i = queue.pop()!;
      const x = i % width;
      const y = Math.floor(i / width);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = (y + dy) * width + x + dx;
        if (inside(x + dx, y + dy) && !seen[n] && isWalkable(get(x + dx, y + dy))) {
          seen[n] = 1;
          queue.push(n);
        }
      }
    }
    return seen;
  };
  const lakeAccess = { ...lake };
  for (let i = 0; i < 60 && lakeMask[Math.floor(lakeAccess.y) * width + Math.floor(lakeAccess.x)]; i++) {
    lakeAccess.x += Math.cos(toward(lake, center)) * 0.5;
    lakeAccess.y += Math.sin(toward(lake, center)) * 0.5;
  }
  const carve = (to: Vec2) => {
    const from = { x: center.x + 0.5, y: center.y + 3.5 };
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    const wobble = rng.range(0, Math.PI * 2);
    for (let s = 0; s <= len * 2; s++) {
      const f = s / (len * 2);
      const side = Math.sin(f * Math.PI * 2 + wobble) * 2 * Math.sin(f * Math.PI);
      const nx = -(to.y - from.y) / len;
      const ny = (to.x - from.x) / len;
      const x = Math.floor(from.x + (to.x - from.x) * f + nx * side);
      const y = Math.floor(from.y + (to.y - from.y) * f + ny * side);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const tile = get(x + dx, y + dy);
          const border = x + dx < 2 || y + dy < 2 || x + dx >= width - 2 || y + dy >= height - 2;
          if (border || lakeMask[(y + dy) * width + x + dx] || !(tile === Tile.Tree || tile === Tile.Rock || tile === Tile.Water)) continue;
          set(x + dx, y + dy, Tile.Grass);
        }
      }
    }
  };
  let seen = reachable();
  for (const target of [lakeAccess, field, caveExit]) {
    const i = Math.floor(target.y) * width + Math.floor(target.x);
    if (!seen[i]) {
      carve(target);
      seen = reachable();
    }
  }
  for (let i = 0; i < tiles.length; i++) if (!seen[i] && isWalkable(tiles[i] as TileId)) tiles[i] = tiles[i] === Tile.Cave ? Tile.Rock : Tile.Tree;

  // 6. Patches of hiding cover in the clearings, placed only over open grass so reachability holds.
  const patches = rng.int(rules.coverPatches[0], rules.coverPatches[1]);
  for (let n = 0, tries = 0; n < patches && tries < 600; tries++) {
    const c = { x: rng.int(4, width - 5), y: rng.int(4, height - 5) };
    if (dist(c.x, c.y, center) < 18 || get(c.x, c.y) !== Tile.Grass) continue;
    const rx = rng.range(2, 3.6);
    const ry = rng.range(1.6, 3);
    for (let y = c.y - 4; y <= c.y + 4; y++) {
      for (let x = c.x - 4; x <= c.x + 4; x++) {
        if (get(x, y) === Tile.Grass && dist(x, y, c, rx, ry) < rng.range(0.8, 1.15)) set(x, y, Tile.TallGrass);
      }
    }
    n++;
  }
  const cover = new Uint8Array(width * height);
  for (let i = 0; i < tiles.length; i++) if (tiles[i] === Tile.Wheat || tiles[i] === Tile.TallGrass) cover[i] = 1;

  // Interiors: each connected run of interior floor is its own space. The horn is always space 1.
  const spaces = new Uint8Array(width * height);
  const rooms: Room[] = [];
  const hornStart = (center.y - 1) * width + center.x;
  const starts = [hornStart, ...Array.from(tiles.keys()).filter((i) => tiles[i] === Tile.Cave && i !== hornStart)];
  for (const s of starts) {
    if (spaces[s] || tiles[s] !== Tile.Cave) continue;
    const space = rooms.length + 1;
    const members: number[] = [];
    const queue = [s];
    spaces[s] = space;
    while (queue.length > 0) {
      const i = queue.pop()!;
      members.push(i);
      const x = i % width;
      const y = Math.floor(i / width);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = (y + dy) * width + x + dx;
        if (inside(x + dx, y + dy) && !spaces[n] && tiles[n] === Tile.Cave) {
          spaces[n] = space;
          queue.push(n);
        }
      }
    }
    // The spot to hide in: the floor tile farthest from the open arena.
    const depth = new Map<number, number>();
    const frontier = members.filter((i) => [1, -1, width, -width].some((d) => isWalkable(tiles[i + d] as TileId) && !spaces[i + d]));
    for (const i of frontier) depth.set(i, 0);
    for (let k = 0; k < frontier.length; k++) {
      const i = frontier[k];
      for (const d of [1, -1, width, -width]) {
        if (spaces[i + d] === space && !depth.has(i + d)) {
          depth.set(i + d, depth.get(i)! + 1);
          frontier.push(i + d);
        }
      }
    }
    let deepest = members[0];
    for (const i of members) if ((depth.get(i) ?? 0) > (depth.get(deepest) ?? 0)) deepest = i;
    rooms.push({ space, kind: s === hornStart ? "cornucopia" : "cave", spot: { x: (deepest % width) + 0.5, y: Math.floor(deepest / width) + 0.5 } });
  }

  // 7. Labels for the preview, anchored on the terrain they name.
  const L = rules.labels;
  const named: Landmark[] = [{ id: "lake", label: L.lake, pos: lake }];
  const liveStream = streamTiles.filter((s) => get(Math.floor(s.x), Math.floor(s.y)) === Tile.Water);
  if (liveStream.length > 0) named.push({ id: "stream", label: L.stream, pos: liveStream[Math.floor(liveStream.length * 0.45)] });
  named.push({ id: "grain-field", label: L.field, pos: field });
  named.push({ id: "cave", label: L.cave, pos: outcrop });
  let forest: Vec2 = { x: 7.5, y: 7.5 };
  let best = -1;
  for (let y = 7; y < height - 7; y += 2) {
    for (let x = 8; x < width - 8; x += 2) {
      if (fromCenter(x, y) < 18 || named.some((l) => dist(x + 0.5, y + 0.5, l.pos) < 11)) continue;
      let n = 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (get(x + dx, y + dy) === Tile.Tree) n++;
      if (n > best) {
        best = n;
        forest = { x: x + 0.5, y: y + 0.5 };
      }
    }
  }
  const landmarks: Landmark[] = [
    { id: "cornucopia", label: "Cornucopia", pos: { x: center.x, y: center.y - 1 } },
    { id: "forest", label: L.forest, pos: forest },
    ...named,
  ];

  const map: ArenaMap = { id: spec.id, gamesNumber: spec.gamesNumber, biome: spec.biome, width, height, tiles, center, plates, shore: [], landmarks, cover, spaces, rooms };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isWalkable(get(x, y))) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => get(x + dx, y + dy) === Tile.Water)) map.shore.push({ x: x + 0.5, y: y + 0.5 });
    }
  }
  return map;
}

function toward(from: Vec2, to: Vec2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** The 74th arena (forest, lake, stream, grain field, cave) laid out from `seed`. */
export function generate74thArena(seed = 74): ArenaMap {
  return generateArena({ id: "g74-forest", gamesNumber: 74, biome: "forest" }, seed);
}
