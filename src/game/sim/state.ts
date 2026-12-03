import { Rng } from "./rng";

export type Vec2 = { x: number; y: number };

export type TributeEntity = {
  id: string;
  pos: Vec2;
  /** Tiles per second. */
  speed: number;
  heading: number;
  alive: boolean;
};

export type SimState = {
  seed: number;
  tick: number;
  rngState: number;
  width: number;
  height: number;
  tributes: TributeEntity[];
};

export type SimInput = {
  /** Player movement intent, each axis in [-1, 1]. */
  move?: Vec2;
};

export function createInitialState(seed: number, opts: { tributes?: number; width?: number; height?: number } = {}): SimState {
  const width = opts.width ?? 40;
  const height = opts.height ?? 30;
  const rng = new Rng(seed);
  const count = opts.tributes ?? 24;
  const tributes: TributeEntity[] = [];
  // Launch plates in a ring around the arena centre, as around the Cornucopia.
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    tributes.push({
      id: `t${i}`,
      pos: { x: width / 2 + Math.cos(angle) * 8, y: height / 2 + Math.sin(angle) * 8 },
      speed: rng.range(2, 4),
      heading: rng.range(0, Math.PI * 2),
      alive: true,
    });
  }
  return { seed, tick: 0, rngState: rng.getState(), width, height, tributes };
}
