import type { Vec2 } from "../state";
import { type ArenaMap, blocksSight, isPassable, isWalkable, Tile, tileAt, type TileId } from "./map";

/** Path cost multiplier for a water tile when swimming is allowed, so routes prefer land. */
const WATER_COST = 3;

const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
] as const;

/**
 * A* on the tile grid with 8-way movement (no corner cutting). Returns tile-centre waypoints
 * from the start (exclusive) to the goal, or null if unreachable within the node budget.
 * Land only unless `swim` is set; then water tiles are allowed at a higher cost.
 */
export function findPath(map: ArenaMap, from: Vec2, to: Vec2, budget = 5000, swim = false): Vec2[] | null {
  const ok = swim ? isPassable : isWalkable;
  const W = map.width;
  const sx = Math.floor(from.x);
  const sy = Math.floor(from.y);
  let gx = Math.floor(to.x);
  let gy = Math.floor(to.y);
  if (!isWalkable(tileAt(map, gx, gy))) {
    const near = nearestWalkable(map, to);
    if (!near) return null;
    gx = near.x;
    gy = near.y;
  }
  const start = sy * W + sx;
  const goal = gy * W + gx;
  if (start === goal) return [];

  const g = new Map<number, number>([[start, 0]]);
  const parent = new Map<number, number>();
  const closed = new Set<number>();
  const heap: [number, number][] = [];
  const h = (i: number) => {
    const dx = Math.abs((i % W) - gx);
    const dy = Math.abs(Math.floor(i / W) - gy);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  const push = (f: number, i: number) => {
    heap.push([f, i]);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1;
        const r = l + 1;
        let m = c;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c], heap[m]];
        c = m;
      }
    }
    return top;
  };

  push(h(start), start);
  let expanded = 0;
  while (heap.length > 0 && expanded < budget) {
    const [, cur] = pop();
    if (cur === goal) {
      const path: Vec2[] = [];
      for (let n = goal; n !== start; n = parent.get(n)!) path.push({ x: (n % W) + 0.5, y: Math.floor(n / W) + 0.5 });
      return path.reverse();
    }
    if (closed.has(cur)) continue;
    closed.add(cur);
    expanded++;
    const cx = cur % W;
    const cy = Math.floor(cur / W);
    for (const [dx, dy, cost] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      const tile = tileAt(map, nx, ny);
      if (!ok(tile)) continue;
      if (dx && dy && (!ok(tileAt(map, cx + dx, cy)) || !ok(tileAt(map, cx, cy + dy)))) continue;
      const n = ny * W + nx;
      if (closed.has(n)) continue;
      const ng = g.get(cur)! + cost * (tile === Tile.Water ? WATER_COST : 1);
      if (ng < (g.get(n) ?? Infinity)) {
        g.set(n, ng);
        parent.set(n, cur);
        push(ng + h(n), n);
      }
    }
  }
  return null;
}

export function nearestWalkable(map: ArenaMap, pos: Vec2, maxRadius = 6): { x: number; y: number } | null {
  const px = Math.floor(pos.x);
  const py = Math.floor(pos.y);
  for (let r = 0; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (isWalkable(tileAt(map, px + dx, py + dy))) return { x: px + dx, y: py + dy };
      }
    }
  }
  return null;
}

/** True if nothing that blocks sight lies on the straight line between two points. */
export function lineOfSight(map: ArenaMap, a: Vec2, b: Vec2): boolean {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (blocksSight(tileAt(map, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t) as TileId)) return false;
  }
  return true;
}
