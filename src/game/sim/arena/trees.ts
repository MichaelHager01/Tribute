import type { Rng } from "../rng";
import type { Vec2 } from "../state";
import { BIOMES } from "./biomes";
import { type ArenaMap, Tile, tileAt } from "./map";
import type { ArenaTribute, TreeClimb } from "./types";
import { TICKS_PER_SECOND } from "./types";

/** Seconds to climb up a tree, by climbing level 0–5. */
export const CLIMB_UP_SECONDS = [4, 3.2, 2.5, 1.8, 1.2, 0.6] as const;
/** Seconds to come back down, by climbing level 0–5. */
export const CLIMB_DOWN_SECONDS = [2.5, 2, 1.6, 1.2, 0.8, 0.4] as const;
/** Chance that a tribute with no climbing skill falls, on each climb up and on each climb down. */
export const FALL_CHANCE = 0.2;
/** Share of max health a fall takes: 50 of 100. */
export const FALL_DAMAGE_SHARE = 0.5;
/** A tree is in reach when its center is this close (the 8 tiles around it). */
const REACH = 1.3;

const level = (t: ArenaTribute) => Math.max(0, Math.min(5, Math.round(t.skills.climbing ?? 0)));

export function climbTicks(climbing: number, phase: "up" | "down"): number {
  const lvl = Math.max(0, Math.min(5, Math.round(climbing)));
  return Math.round((phase === "up" ? CLIMB_UP_SECONDS : CLIMB_DOWN_SECONDS)[lvl] * TICKS_PER_SECOND);
}

/** Whether a tree tile can be climbed: a real tree (not cactus, building, or the arena's edge). */
export function isClimbableTree(map: ArenaMap, x: number, y: number): boolean {
  if (!BIOMES[map.biome].climbable) return false;
  if (x < 2 || y < 2 || x >= map.width - 2 || y >= map.height - 2) return false;
  return tileAt(map, x, y) === Tile.Tree;
}

/** The nearest climbable tree within reach of `pos`, if any. */
export function treeInReach(map: ArenaMap, pos: Vec2): { x: number; y: number } | undefined {
  let best: { x: number; y: number } | undefined;
  let bestD = REACH;
  const px = Math.floor(pos.x);
  const py = Math.floor(pos.y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const x = px + dx;
      const y = py + dy;
      if (!isClimbableTree(map, x, y)) continue;
      const d = Math.hypot(x + 0.5 - pos.x, y + 0.5 - pos.y);
      if (d < bestD) {
        best = { x, y };
        bestD = d;
      }
    }
  }
  return best;
}

/** The tree a tribute is sitting in at the top, or undefined while on the ground or still climbing. */
export function treeOf(t: Pick<ArenaTribute, "tree">): { x: number; y: number } | undefined {
  return t.tree?.phase === "top" ? { x: t.tree.x, y: t.tree.y } : undefined;
}

/** True when a tribute is at the top of a tree. */
export function isInTree(t: Pick<ArenaTribute, "tree">): boolean {
  return t.tree?.phase === "top";
}

/** True while climbing up or down: the tribute can't move, attack, or act until it's done. */
export function isClimbing(t: Pick<ArenaTribute, "tree">): boolean {
  return !!t.tree && t.tree.phase !== "top";
}

export function sameTree(a: Pick<ArenaTribute, "tree">, b: Pick<ArenaTribute, "tree">): boolean {
  const ta = treeOf(a);
  const tb = treeOf(b);
  return !!ta && !!tb && ta.x === tb.x && ta.y === tb.y;
}

/** Standing on the ground right below a tree, under its canopy: one of the 8 tiles around it. */
export function underCanopy(pos: Vec2, tree: { x: number; y: number }): boolean {
  return Math.max(Math.abs(Math.floor(pos.x) - tree.x), Math.abs(Math.floor(pos.y) - tree.y)) <= 1;
}

/** 0–1: how far up the tree a tribute is (for drawing the climb). */
export function climbProgress(t: Pick<ArenaTribute, "tree">): number {
  const c = t.tree;
  if (!c) return 0;
  if (c.phase === "top") return 1;
  const done = 1 - c.left / c.total;
  return c.phase === "up" ? done : 1 - done;
}

function rollFall(t: ArenaTribute, rng: Rng, total: number): number | undefined {
  if (level(t) > 0 || !rng.chance(FALL_CHANCE)) return undefined;
  return rng.int(1, Math.max(1, total - 1));
}

/** Starts climbing the tree within reach (or `tree`). Returns false if there's nothing to climb. */
export function startClimb(map: ArenaMap, t: ArenaTribute, rng: Rng, tree?: { x: number; y: number }): boolean {
  if (t.tree) return false;
  const target = tree && isClimbableTree(map, tree.x, tree.y) && underCanopy(t.pos, tree) ? tree : treeInReach(map, t.pos);
  if (!target) return false;
  const total = climbTicks(level(t), "up");
  t.tree = { x: target.x, y: target.y, phase: "up", left: total, total, base: { ...t.pos }, fallAt: rollFall(t, rng, total) };
  t.moving = false;
  t.sprinting = false;
  return true;
}

/** Starts climbing down from the top. */
export function startDescent(t: ArenaTribute, rng: Rng): boolean {
  if (t.tree?.phase !== "top") return false;
  const total = climbTicks(level(t), "down");
  Object.assign(t.tree, { phase: "down", left: total, total, fallAt: rollFall(t, rng, total) } satisfies Partial<TreeClimb>);
  t.pos = { ...t.tree.base };
  return true;
}

/** Puts a tribute straight back on the ground beside its tree (after a fall, or when it dies up there). */
export function leaveTree(t: ArenaTribute) {
  if (!t.tree) return;
  t.pos = { ...t.tree.base };
  t.tree = undefined;
}

/**
 * Advances a climb by one tick. "busy" while climbing (the tribute can't do anything else),
 * "fell" on the tick a tribute with no climbing skill slips, otherwise "free".
 */
export function advanceClimb(t: ArenaTribute): "busy" | "fell" | "free" {
  const c = t.tree;
  if (!c || c.phase === "top") return "free";
  t.moving = false;
  t.sprinting = false;
  c.left--;
  if (c.fallAt !== undefined && c.left <= c.fallAt) {
    leaveTree(t);
    return "fell";
  }
  if (c.left > 0) return "busy";
  if (c.phase === "up") {
    c.phase = "top";
    c.left = 0;
    c.fallAt = undefined;
    t.pos = { x: c.x + 0.5, y: c.y + 0.5 };
  } else leaveTree(t);
  return "busy";
}
