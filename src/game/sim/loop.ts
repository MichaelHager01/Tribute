export const TICK_RATE = 20;
export const TICK_MS = 1000 / TICK_RATE;

/** Caps catch-up after a long frame (e.g. a backgrounded tab) so the sim never spirals. */
const MAX_TICKS_PER_ADVANCE = 10;

/**
 * Fixed-step accumulator. The renderer calls `advance` with real elapsed time; the simulation
 * only ever sees whole ticks of TICK_MS, which keeps replays deterministic.
 */
export class FixedStepLoop {
  private accumulator = 0;
  private tickCount = 0;

  constructor(private readonly onTick: (tick: number) => void) {}

  /** Returns how many ticks ran. */
  advance(elapsedMs: number): number {
    this.accumulator += Math.max(0, elapsedMs);
    let ran = 0;
    while (this.accumulator >= TICK_MS && ran < MAX_TICKS_PER_ADVANCE) {
      this.onTick(this.tickCount);
      this.tickCount++;
      this.accumulator -= TICK_MS;
      ran++;
    }
    if (ran === MAX_TICKS_PER_ADVANCE) this.accumulator = Math.min(this.accumulator, TICK_MS);
    return ran;
  }

  /** 0..1 progress toward the next tick, for render interpolation. */
  get alpha(): number {
    return this.accumulator / TICK_MS;
  }

  get ticks(): number {
    return this.tickCount;
  }
}
