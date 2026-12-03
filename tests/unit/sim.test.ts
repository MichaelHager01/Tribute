import { describe, expect, it } from "vitest";
import { createInitialState, FixedStepLoop, Rng, seedFromString, step, TICK_MS } from "@/game/sim";

describe("Rng", () => {
  it("produces the same sequence for the same seed", () => {
    const a = new Rng(74);
    const b = new Rng(74);
    expect(Array.from({ length: 5 }, () => a.next())).toEqual(Array.from({ length: 5 }, () => b.next()));
  });

  it("differs across seeds and stays in range", () => {
    const a = new Rng(1);
    const b = new Rng(2);
    expect(a.next()).not.toEqual(b.next());
    for (let i = 0; i < 1000; i++) {
      const n = a.int(10, 12);
      expect(n).toBeGreaterThanOrEqual(10);
      expect(n).toBeLessThanOrEqual(12);
    }
  });

  it("resumes from saved state", () => {
    const a = new Rng(99);
    a.next();
    const saved = a.getState();
    const expected = a.next();
    const b = new Rng(0);
    b.setState(saved);
    expect(b.next()).toEqual(expected);
  });

  it("hashes strings to stable seeds", () => {
    expect(seedFromString("games-74")).toEqual(seedFromString("games-74"));
    expect(seedFromString("games-74")).not.toEqual(seedFromString("games-75"));
  });
});

describe("FixedStepLoop", () => {
  it("runs whole ticks only and carries the remainder", () => {
    let ticks = 0;
    const loop = new FixedStepLoop(() => ticks++);
    expect(loop.advance(TICK_MS * 2.5)).toBe(2);
    expect(loop.alpha).toBeCloseTo(0.5);
    expect(loop.advance(TICK_MS * 0.5)).toBe(1);
    expect(ticks).toBe(3);
  });

  it("caps catch-up after a long stall", () => {
    const loop = new FixedStepLoop(() => {});
    expect(loop.advance(60_000)).toBe(10);
    expect(loop.advance(0)).toBe(1);
  });
});

describe("simulation step", () => {
  it("replays identically from the same seed and inputs", () => {
    const run = () => {
      let s = createInitialState(74);
      for (let i = 0; i < 200; i++) s = step(s, { move: { x: i % 2, y: 0 } });
      return s;
    };
    expect(run()).toEqual(run());
  });

  it("does not mutate the previous state", () => {
    const s0 = createInitialState(7);
    const snapshot = structuredClone(s0);
    step(s0);
    expect(s0).toEqual(snapshot);
  });
});
