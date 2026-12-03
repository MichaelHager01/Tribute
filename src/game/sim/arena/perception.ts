import type { Vec2 } from "../state";
import { type ArenaMap, inCover } from "./map";
import { lineOfSight } from "./pathfinding";

/** How many tiles away (in any direction, diagonals included) a tribute in cover can still be seen from. */
export const COVER_SIGHT_TILES = 1;

/** True when `target` stands in cover and `viewer` is outside the 8 tiles around it. */
export function hiddenFrom(map: ArenaMap, viewer: Vec2, target: Vec2): boolean {
  if (!inCover(map, target)) return false;
  const dx = Math.abs(Math.floor(viewer.x) - Math.floor(target.x));
  const dy = Math.abs(Math.floor(viewer.y) - Math.floor(target.y));
  return Math.max(dx, dy) > COVER_SIGHT_TILES;
}

/** What one tribute can see of another: within vision range, in the open or close enough to spot in cover, and with a clear line. */
export function canSee(map: ArenaMap, viewer: Vec2, target: Vec2, vision: number): boolean {
  return Math.hypot(viewer.x - target.x, viewer.y - target.y) <= vision && !hiddenFrom(map, viewer, target) && lineOfSight(map, viewer, target);
}
