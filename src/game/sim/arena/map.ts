import type { Vec2 } from "../state";
import type { BiomeId } from "./biomes";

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
  gamesNumber: number;
  biome: BiomeId;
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
  /** Enclosed space per tile: 0 is the open arena, then one id per interior in `rooms`. */
  spaces: Uint8Array;
  rooms: Room[];
};

/** A walk-in interior: the Cornucopia's horn or a cave. `spot` is a tile deep inside it. */
export type Room = { space: number; kind: "cornucopia" | "cave"; spot: Vec2 };

export function tileAt(map: ArenaMap, x: number, y: number): TileId {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return Tile.Tree;
  return map.tiles[ty * map.width + tx] as TileId;
}

export function isWalkable(tile: TileId): boolean {
  return tile === Tile.Grass || tile === Tile.Wheat || tile === Tile.Cave || tile === Tile.Plate || tile === Tile.TallGrass;
}

/** Land plus water: everything a tribute can move through (water by swimming). */
export function isPassable(tile: TileId): boolean {
  return tile === Tile.Water || isWalkable(tile);
}

export function inWater(map: ArenaMap, pos: Vec2): boolean {
  return tileAt(map, pos.x, pos.y) === Tile.Water;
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

