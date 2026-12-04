import type { Vec2 } from "../state";
import { type ArenaMap, inWater } from "./map";
import { roomAt, spaceAt } from "./perception";
import type { ArenaState, ArenaTribute, Footprint } from "./types";
import { TICKS_PER_SECOND } from "./types";

/** A moving tribute leaves a print every this many ticks (0.3 s), alternating left and right foot. */
export const FOOTPRINT_STRIDE_TICKS = 6;
/** Each tracking star keeps footprints visible to that tribute this much longer. */
export const TRACKING_SECONDS_PER_STAR = 3;
/** Prints are gone for everyone after the longest a 5-star tracker can see them (15 s). */
export const FOOTPRINT_MAX_TICKS = 5 * TRACKING_SECONDS_PER_STAR * TICKS_PER_SECOND;
/** How far a computer tracker looks for a trail to pick up. */
const TRAIL_PICKUP_RANGE = 8;
/** How far ahead along a trail a tracker will follow it. */
const TRAIL_FOLLOW_RANGE = 30;

const tracking = (t: Pick<ArenaTribute, "skills">) => Math.max(0, Math.min(5, Math.round(t.skills.tracking ?? 0)));

/** How long footprints stay visible to a tribute with this tracking level: 3 s per star, none at 0. */
export function footprintLifetimeTicks(level: number): number {
  return Math.max(0, Math.min(5, Math.round(level))) * TRACKING_SECONDS_PER_STAR * TICKS_PER_SECOND;
}

/** Ground that takes prints: land only, not water, not up a tree, not the Cornucopia's metal floor. */
function takesPrints(map: ArenaMap, t: ArenaTribute): boolean {
  return !t.tree && !inWater(map, t.pos) && roomAt(map, t.pos)?.kind !== "cornucopia";
}

/** Lays this tick's prints for every moving tribute and lets old ones fade away. */
export function updateFootprints(map: ArenaMap, state: ArenaState) {
  const prints = (state.footprints ??= []);
  state.tributes.forEach((t, i) => {
    if (!t.alive || !t.moving || (state.tick + i) % FOOTPRINT_STRIDE_TICKS !== 0 || !takesPrints(map, t)) return;
    const side = Math.floor((state.tick + i) / FOOTPRINT_STRIDE_TICKS) % 2 === 0 ? 1 : -1;
    const nx = -Math.sin(t.heading) * 0.12 * side;
    const ny = Math.cos(t.heading) * 0.12 * side;
    prints.push({ x: t.pos.x + nx, y: t.pos.y + ny, angle: t.heading, tick: state.tick, by: t.id });
  });
  if (state.tick % TICKS_PER_SECOND === 0) state.footprints = prints.filter((f) => state.tick - f.tick < FOOTPRINT_MAX_TICKS);
}

/**
 * The footprints `viewer` can see, with how faded each one is (1 fresh … 0 gone). Their own prints
 * are left out; prints in a different space (inside a cave versus outside) can't be seen.
 */
export function visibleFootprints(map: ArenaMap, state: ArenaState, viewer: ArenaTribute): { print: Footprint; fade: number }[] {
  const life = footprintLifetimeTicks(tracking(viewer));
  if (life === 0) return [];
  const here = spaceAt(map, viewer.pos);
  const out: { print: Footprint; fade: number }[] = [];
  for (const f of state.footprints ?? []) {
    const age = state.tick - f.tick;
    if (f.by === viewer.id || age >= life || spaceAt(map, f) !== here) continue;
    out.push({ print: f, fade: 1 - age / life });
  }
  return out;
}

/**
 * For a computer tracker: picks up the freshest trail of anyone `isPrey` within reach and returns
 * where it leads (that tribute's newest visible print), or undefined if there's no trail.
 */
export function followTrail(map: ArenaMap, state: ArenaState, t: ArenaTribute, isPrey: (id: string) => boolean): { goal: Vec2; preyId: string } | undefined {
  const seen = visibleFootprints(map, state, t);
  let pick: Footprint | undefined;
  for (const { print } of seen) {
    if (!isPrey(print.by) || Math.hypot(print.x - t.pos.x, print.y - t.pos.y) > TRAIL_PICKUP_RANGE) continue;
    if (!pick || print.tick > pick.tick) pick = print;
  }
  if (!pick) return undefined;
  let lead = pick;
  for (const { print } of seen) {
    if (print.by === pick.by && print.tick > lead.tick && Math.hypot(print.x - t.pos.x, print.y - t.pos.y) <= TRAIL_FOLLOW_RANGE) lead = print;
  }
  return { goal: { x: lead.x, y: lead.y }, preyId: pick.by };
}
