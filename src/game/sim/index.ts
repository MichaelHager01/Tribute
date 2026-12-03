// Pure TypeScript simulation. No Phaser, DOM, or browser imports allowed in this folder, so the
// same code can run on a Colyseus server for multiplayer later.
export { FixedStepLoop, TICK_MS, TICK_RATE } from "./loop";
export { Rng, seedFromString } from "./rng";
export { createInitialState, type SimInput, type SimState, type TributeEntity, type Vec2 } from "./state";
export { step } from "./step";
