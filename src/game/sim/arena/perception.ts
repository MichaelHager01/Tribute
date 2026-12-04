import type { Vec2 } from "../state";
import { type ArenaMap, inCover, type Room } from "./map";
import { lineOfSight } from "./pathfinding";
import { isInTree, sameTree, treeOf, underCanopy } from "./trees";
import { isInFirelight } from "./fire";
import { type ArenaState, type ArenaTribute, FIRELIGHT_SIGHT } from "./types";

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

type Seen = Pick<ArenaTribute, "pos" | "tree"> & { skills?: ArenaTribute["skills"] };

/** Each camouflage star shrinks the distance others can spot a tribute from by this share of their vision. */
export const CAMO_RANGE_PER_STAR = 0.12;
/** From this camouflage level, a tribute in cover is seen only from the 4 tiles beside it, not the diagonals. */
export const CAMO_DEEP_COVER = 4;

const camouflage = (t: Seen) => Math.max(0, Math.min(5, Math.round(t.skills?.camouflage ?? 0)));

/** The single place light overrides camouflage and cover: a tribute standing in a campfire's glow is exposed. */
export function exposedByFirelight(state: ArenaState | undefined, pos: Vec2): boolean {
  return !!state && isInFirelight(state, pos);
}

/**
 * How far away `target` can be spotted by a viewer with `vision` tiles of sight: shorter the better
 * their camouflage, and at least FIRELIGHT_SIGHT tiles for anyone standing in firelight.
 */
export function spotRange(target: Seen, vision: number, state?: ArenaState): number {
  if (exposedByFirelight(state, target.pos)) return Math.max(vision, FIRELIGHT_SIGHT);
  return vision * (1 - CAMO_RANGE_PER_STAR * camouflage(target));
}

/**
 * `hiddenFrom` for tributes, adding trees and camouflage. A tribute at the top of a tree is seen
 * only by tributes in the same tree and by those standing directly below it, under its canopy.
 * From the top a tribute sees out as usual. In cover, a tribute with camouflage 4 or 5 is seen
 * only from the 4 tiles beside it (the diagonals no longer see them). Firelight cancels cover.
 */
export function hiddenTribute(map: ArenaMap, viewer: Seen, target: Seen, state?: ArenaState): boolean {
  const tt = treeOf(target);
  if (tt) {
    if (treeOf(viewer)) return !sameTree(viewer, target);
    return spaceAt(map, viewer.pos) !== 0 || !underCanopy(viewer.pos, tt);
  }
  if (spaceAt(map, viewer.pos) !== spaceAt(map, target.pos)) return true;
  if (!inCover(map, target.pos) || exposedByFirelight(state, target.pos)) return false;
  const dx = Math.abs(Math.floor(viewer.pos.x) - Math.floor(target.pos.x));
  const dy = Math.abs(Math.floor(viewer.pos.y) - Math.floor(target.pos.y));
  return camouflage(target) >= CAMO_DEEP_COVER ? dx + dy > COVER_SIGHT_TILES : Math.max(dx, dy) > COVER_SIGHT_TILES;
}

/**
 * `canSee` for tributes: within the target's spotting range (vision cut by their camouflage),
 * not hidden, and with a clear line. Height clears the line of sight from or into a treetop.
 */
export function perceives(map: ArenaMap, viewer: Seen, target: Seen, vision: number, state?: ArenaState): boolean {
  const d = Math.hypot(viewer.pos.x - target.pos.x, viewer.pos.y - target.pos.y);
  if (d > spotRange(target, vision, state) || hiddenTribute(map, viewer, target, state)) return false;
  return isInTree(viewer) || isInTree(target) || lineOfSight(map, viewer.pos, target.pos);
}

/** What one tribute can see of another: within vision range, not hidden by cover or walls of a space, and with a clear line. */
export function canSee(map: ArenaMap, viewer: Vec2, target: Vec2, vision: number): boolean {
  return Math.hypot(viewer.x - target.x, viewer.y - target.y) <= vision && !hiddenFrom(map, viewer, target) && lineOfSight(map, viewer, target);
}
