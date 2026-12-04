import type { Vec2 } from "../state";
import type { ArenaState, ArenaTribute } from "./types";
import { FIRE_LIGHT_RADIUS, FIRE_LIGHT_SECONDS, FIRE_WARM_RADIUS, FIRST_AID_BONUS, MEDICINE_HEAL, TICKS_PER_SECOND } from "./types";

type Fires = Pick<ArenaState, "fires">;

const within = (state: Fires, pos: Vec2, radius: number) => state.fires.some((f) => Math.hypot(f.pos.x - pos.x, f.pos.y - pos.y) <= radius);

/**
 * True when `pos` is lit by a campfire. Anyone standing there stands out at night: seen from
 * FIRELIGHT_SIGHT tiles, and cover or camouflage doesn't hide them.
 */
export function isInFirelight(state: Fires, pos: Vec2): boolean {
  return within(state, pos, FIRE_LIGHT_RADIUS);
}

/** Close enough to a campfire to be kept warm on a cold night. */
export function warmedByFire(state: Fires, pos: Vec2): boolean {
  return within(state, pos, FIRE_WARM_RADIUS);
}

/** Ticks to light a fire at a fire-starting level (0–5). */
export function fireLightTicks(fireStarting: number): number {
  const lvl = Math.max(0, Math.min(5, Math.round(fireStarting)));
  return Math.round(FIRE_LIGHT_SECONDS[lvl] * TICKS_PER_SECOND);
}

/** HP one medicine kit restores for this tribute: +FIRST_AID_BONUS per first-aid level. */
export function medicineHeal(t: Pick<ArenaTribute, "skills">): number {
  return MEDICINE_HEAL + FIRST_AID_BONUS * Math.max(0, Math.min(5, Math.round(t.skills.first_aid ?? 0)));
}
