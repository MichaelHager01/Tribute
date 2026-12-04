import type { Vec2 } from "../state";
import { type ArenaMap, inCover, type Room } from "./map";
import { lineOfSight } from "./pathfinding";
import { isInTree, sameTree, treeOf, underCanopy } from "./trees";
import type { ArenaTribute } from "./types";

/** How many tiles away (in any direction, diagonals included) a tribute in cover can still be seen from. */
export const COVER_SIGHT_TILES = 1;

/** The enclosed space a position is in: 0 for the open arena, otherwise a `rooms` space id. */
export function spaceAt(map: ArenaMap, pos: Vec2): number {
  const tx = Math.floor(pos.x);
  const ty = Math.floor(pos.y);
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return 0;
  return map.spaces[ty * map.width + tx];
}

export function roomAt(map: ArenaMap, pos: Vec2): Room | undefined {
  const s = spaceAt(map, pos);
  return s ? map.rooms[s - 1] : undefined;
}

/**
 * True when `viewer` can't see `target` because of where they stand: in different spaces (inside
 * the Cornucopia or a cave versus anywhere else), or `target` in cover outside the 8 tiles around it.
 */
export function hiddenFrom(map: ArenaMap, viewer: Vec2, target: Vec2): boolean {
  if (spaceAt(map, viewer) !== spaceAt(map, target)) return true;
  if (!inCover(map, target)) return false;
  const dx = Math.abs(Math.floor(viewer.x) - Math.floor(target.x));
  const dy = Math.abs(Math.floor(viewer.y) - Math.floor(target.y));
  return Math.max(dx, dy) > COVER_SIGHT_TILES;
}

type Seen = Pick<ArenaTribute, "pos" | "tree">;

/**
 * `hiddenFrom` for tributes, adding trees. A tribute at the top of a tree is seen only by
 * tributes in the same tree and by those standing directly below it, under its canopy. From the
 * top a tribute sees out as usual.
 */
export function hiddenTribute(map: ArenaMap, viewer: Seen, target: Seen): boolean {
  const tt = treeOf(target);
  if (tt) {
    if (treeOf(viewer)) return !sameTree(viewer, target);
    return spaceAt(map, viewer.pos) !== 0 || !underCanopy(viewer.pos, tt);
  }
  return hiddenFrom(map, viewer.pos, target.pos);
}

/** `canSee` for tributes. Height clears the line of sight: nothing blocks a view from or into a treetop. */
export function perceives(map: ArenaMap, viewer: Seen, target: Seen, vision: number): boolean {
  if (Math.hypot(viewer.pos.x - target.pos.x, viewer.pos.y - target.pos.y) > vision || hiddenTribute(map, viewer, target)) return false;
  return isInTree(viewer) || isInTree(target) || lineOfSight(map, viewer.pos, target.pos);
}

/** What one tribute can see of another: within vision range, not hidden by cover or walls of a space, and with a clear line. */
export function canSee(map: ArenaMap, viewer: Vec2, target: Vec2, vision: number): boolean {
  return Math.hypot(viewer.x - target.x, viewer.y - target.y) <= vision && !hiddenFrom(map, viewer, target) && lineOfSight(map, viewer, target);
}
