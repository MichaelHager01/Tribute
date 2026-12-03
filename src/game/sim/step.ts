import { TICK_MS } from "./loop";
import { Rng } from "./rng";
import type { SimInput, SimState } from "./state";

const DT = TICK_MS / 1000;

/**
 * Advances the simulation by one fixed tick. Pure: returns a new state and never touches the
 * input. Placeholder behaviour (tributes wander; tribute 0 follows player input) until the
 * real systems land in later milestones.
 */
export function step(state: SimState, input: SimInput = {}): SimState {
  const rng = new Rng(state.seed);
  rng.setState(state.rngState);

  const tributes = state.tributes.map((t, i) => {
    if (!t.alive) return t;
    let { heading } = t;
    let dx: number;
    let dy: number;
    if (i === 0 && input.move && (input.move.x !== 0 || input.move.y !== 0)) {
      const len = Math.hypot(input.move.x, input.move.y);
      dx = (input.move.x / len) * t.speed * DT;
      dy = (input.move.y / len) * t.speed * DT;
    } else {
      if (rng.chance(0.05)) heading += rng.range(-1, 1);
      dx = Math.cos(heading) * t.speed * DT;
      dy = Math.sin(heading) * t.speed * DT;
    }
    let x = t.pos.x + dx;
    let y = t.pos.y + dy;
    if (x < 0 || x > state.width) {
      heading = Math.PI - heading;
      x = Math.min(Math.max(x, 0), state.width);
    }
    if (y < 0 || y > state.height) {
      heading = -heading;
      y = Math.min(Math.max(y, 0), state.height);
    }
    return { ...t, heading, pos: { x, y } };
  });

  return { ...state, tick: state.tick + 1, rngState: rng.getState(), tributes };
}
