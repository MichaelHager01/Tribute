import { Rng } from "../rng";
import type { Vec2 } from "../state";

export const Tile = {
  Grass: 0,
  Tree: 1,
  Water: 2,
  Wheat: 3,
  Rock: 4,
  Cave: 5,
  Cornucopia: 6,
  Plate: 7,
  TallGrass: 8,
} as const;
export type TileId = (typeof Tile)[keyof typeof Tile];

/** A named place shown on the arena preview before the launch. */
export type Landmark = {
  id: string;
  label: string;
  /** Tile coordinates of the label's anchor. */
  pos: Vec2;
};

export type ArenaMap = {
  id: string;
  width: number;
  height: number;
  tiles: Uint8Array;
  center: Vec2;
  plates: Vec2[];
  /** Walkable tiles next to water, where tributes can drink. */
  shore: Vec2[];
  landmarks: Landmark[];
  /** 1 where a tile is hiding cover (tall plants): a tribute there is seen only from the 8 tiles around it. */
  cover: Uint8Array;
};

export function tileAt(map: ArenaMap, x: number, y: number): TileId {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return Tile.Tree;
  return map.tiles[ty * map.width + tx] as TileId;
}

export function isWalkable(tile: TileId): boolean {
  return tile === Tile.Grass || tile === Tile.Wheat || tile === Tile.Cave || tile === Tile.Plate || tile === Tile.TallGrass;
}

export function inCover(map: ArenaMap, pos: Vec2): boolean {
  const tx = Math.floor(pos.x);
  const ty = Math.floor(pos.y);
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.cover[ty * map.width + tx] === 1;
}

export function walkableAt(map: ArenaMap, x: number, y: number): boolean {
  return isWalkable(tileAt(map, x, y));
}

/** Trees, rock, and the Cornucopia block arrows and sight; water and grass don't. */
export function blocksSight(tile: TileId): boolean {
  return tile === Tile.Tree || tile === Tile.Rock || tile === Tile.Cornucopia;
}

export function nearWater(map: ArenaMap, pos: Vec2, reach = 1.3): boolean {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = Math.floor(pos.x) + dx;
      const y = Math.floor(pos.y) + dy;
      if (tileAt(map, x, y) !== Tile.Water) continue;
      const cx = Math.max(x, Math.min(pos.x, x + 1));
      const cy = Math.max(y, Math.min(pos.y, y + 1));
      if (Math.hypot(pos.x - cx, pos.y - cy) <= reach) return true;
    }
  }
  return false;
}

/**
 * The 74th Hunger Games arena (plan 6.2): Cornucopia on an open plain, forest all around, a
 * lake, a stream with crossings, a field of tall grain, and a rocky outcrop with a cave.
 * The layout is fixed per seed so "the 74th" is the same place every time.
 */
export function generate74thArena(seed = 74): ArenaMap {
  const width = 96;
  const height = 72;
  const rng = new Rng(seed);
  const tiles = new Uint8Array(width * height);
  const set = (x: number, y: number, t: TileId) => {
    if (x >= 0 && y >= 0 && x < width && y < height) tiles[y * width + x] = t;
  };
  const get = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? Tile.Tree : tiles[y * width + x]);
  const center = { x: 48, y: 36 };
  const dist = (x: number, y: number, c: Vec2, rx = 1, ry = 1) => Math.hypot((x - c.x) / rx, (y - c.y) / ry);

  // Forest: random trees smoothed into clumps, thinning toward the plain.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = dist(x + 0.5, y + 0.5, center);
      const p = d < 14 ? 0 : d < 20 ? 0.25 : 0.48;
      set(x, y, rng.chance(p) ? Tile.Tree : Tile.Grass);
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const copy = tiles.slice();
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && copy[(y + dy) * width + x + dx] === Tile.Tree) n++;
        if (dist(x, y, center) < 15) continue;
        tiles[y * width + x] = n >= 5 ? Tile.Tree : n <= 3 ? Tile.Grass : copy[y * width + x];
      }
    }
  }

  // Field of tall grain to the south-west.
  for (let y = 48; y < 66; y++) for (let x = 8; x < 32; x++) if (dist(x, y, { x: 20, y: 57 }, 13, 10) < 1) set(x, y, Tile.Wheat);

  // Rocky outcrop with a cave in the north-west.
  for (let y = 4; y < 22; y++) for (let x = 6; x < 30; x++) if (dist(x, y, { x: 17, y: 12 }, 10, 7) < 1) set(x, y, Tile.Rock);
  for (let y = 9; y < 16; y++) for (let x = 12; x < 23; x++) if (dist(x, y, { x: 17, y: 12 }, 5, 3) < 1) set(x, y, Tile.Cave);
  for (let y = 15; y < 21; y++) for (let x = 16; x < 19; x++) set(x, y, Tile.Cave);
  for (let y = 20; y < 25; y++) for (let x = 13; x < 22; x++) if (get(x, y) === Tile.Tree) set(x, y, Tile.Grass);

  // Lake to the north-east and the stream running south from it.
  for (let y = 10; y < 36; y++) for (let x = 64; x < 92; x++) if (dist(x, y, { x: 78, y: 22 }, 11, 8) < 1) set(x, y, Tile.Water);
  let sx = 74;
  let streamLabel: Vec2 = { x: sx + 1, y: 52 };
  for (let y = 29; y < height; y++) {
    sx += rng.int(-1, 1);
    sx = Math.max(66, Math.min(84, sx));
    if (y === 52) streamLabel = { x: sx + 1, y: y + 0.5 };
    const crossing = y % 14 === 6;
    for (let w = 0; w < 2; w++) set(sx + w, y, crossing ? Tile.Grass : Tile.Water);
    if (crossing) for (let dy = -1; dy <= 1; dy++) for (let w = -5; w < 7; w++) if (get(sx + w, y + dy) !== Tile.Water || dy === 0) set(sx + w, y + dy, Tile.Grass);
  }

  // Clear the plain, then place the Cornucopia (open end to the south) and 24 launch plates.
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (dist(x + 0.5, y + 0.5, center) < 13 && get(x, y) === Tile.Tree) set(x, y, Tile.Grass);
  for (let y = center.y - 2; y < center.y + 1; y++) for (let x = center.x - 2; x < center.x + 2; x++) set(x, y, Tile.Cornucopia);
  const plates: Vec2[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
    const p = { x: Math.floor(center.x + Math.cos(a) * 7) + 0.5, y: Math.floor(center.y + Math.sin(a) * 7) + 0.5 };
    set(Math.floor(p.x), Math.floor(p.y), Tile.Plate);
    plates.push(p);
  }

  // A border of thick forest stands in for the force field.
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (x < 2 || y < 2 || x >= width - 2 || y >= height - 2) set(x, y, Tile.Tree);

  // Fill pockets that can't be reached from the plain so nothing spawns or hides out of reach.
  const seen = new Uint8Array(width * height);
  const queue = [center.y * width + center.x + width * 2];
  seen[queue[0]] = 1;
  while (queue.length > 0) {
    const i = queue.pop()!;
    const x = i % width;
    const y = Math.floor(i / width);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = (y + dy) * width + x + dx;
      if (!seen[n] && isWalkable(get(x + dx, y + dy) as TileId)) {
        seen[n] = 1;
        queue.push(n);
      }
    }
  }
  for (let i = 0; i < tiles.length; i++) if (!seen[i] && isWalkable(tiles[i] as TileId)) tiles[i] = tiles[i] === Tile.Cave ? Tile.Rock : Tile.Tree;

  // Patches of tall grass in the clearings, away from the plain. Placed last and only over open
  // grass so the rest of the layout (and everything reachable) is unchanged.
  for (let patches = 0, tries = 0; patches < 9 && tries < 400; tries++) {
    const c = { x: rng.int(4, width - 5), y: rng.int(4, height - 5) };
    if (dist(c.x, c.y, center) < 18 || get(c.x, c.y) !== Tile.Grass) continue;
    const rx = rng.range(2, 3.6);
    const ry = rng.range(1.6, 3);
    for (let y = c.y - 4; y <= c.y + 4; y++) {
      for (let x = c.x - 4; x <= c.x + 4; x++) {
        if (get(x, y) === Tile.Grass && dist(x, y, c, rx, ry) < rng.range(0.8, 1.15)) set(x, y, Tile.TallGrass);
      }
    }
    patches++;
  }
  const cover = new Uint8Array(width * height);
  for (let i = 0; i < tiles.length; i++) if (tiles[i] === Tile.Wheat || tiles[i] === Tile.TallGrass) cover[i] = 1;

  const landmarks: Landmark[] = [
    { id: "cornucopia", label: "Cornucopia", pos: { x: center.x, y: center.y - 1 } },
    { id: "forest", label: "Forest", pos: { x: 7.5, y: 40.5 } },
    { id: "lake", label: "Lake", pos: { x: 78.5, y: 22.5 } },
    { id: "stream", label: "Stream", pos: streamLabel },
    { id: "grain-field", label: "Grain field", pos: { x: 20.5, y: 57.5 } },
    { id: "cave", label: "Cave", pos: { x: 17.5, y: 12.5 } },
  ];
  const map: ArenaMap = { id: "g74-forest", width, height, tiles, center, plates, shore: [], landmarks, cover };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isWalkable(get(x, y) as TileId)) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => get(x + dx, y + dy) === Tile.Water)) map.shore.push({ x: x + 0.5, y: y + 0.5 });
    }
  }
  return map;
}
