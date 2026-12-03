import { Rng } from "./rng";
import type { Vec2 } from "./state";

/** Tile-based layout of the underground Training Center gym. Units are tiles (16 px). */
export type Rect = { x: number; y: number; w: number; h: number };

export type TrainingStationId =
  | "archery"
  | "knives"
  | "spears"
  | "swords"
  | "weights"
  | "climbing"
  | "knots"
  | "snares"
  | "camouflage"
  | "edible_plants"
  | "fire_starting"
  | "hand_to_hand"
  | "shelter"
  | "first_aid"
  | "tracking"
  | "swimming";

export type TrainingStation = {
  id: TrainingStationId;
  name: string;
  area: Rect;
  /** Props that block movement. */
  solids: Rect[];
  trainer: Vec2;
  /** Open-floor spots where tributes stand to train. */
  spots: Vec2[];
  sign: Vec2;
};

export const ROOM = { width: 40, height: 30, floorTop: 9 } as const;

export const STATIONS: readonly TrainingStation[] = [
  { id: "archery", name: "Archery", area: { x: 1, y: 9, w: 8, h: 4 }, solids: [{ x: 1, y: 9, w: 1, h: 4 }, { x: 7, y: 9, w: 2, h: 1 }], trainer: { x: 7.5, y: 11 }, spots: [{ x: 5, y: 10.5 }, { x: 5, y: 12 }], sign: { x: 5, y: 9.3 } },
  { id: "knives", name: "Knives", area: { x: 1, y: 13, w: 8, h: 4 }, solids: [{ x: 1, y: 13, w: 1, h: 4 }, { x: 6, y: 13.5, w: 2, h: 1 }], trainer: { x: 7.5, y: 15.5 }, spots: [{ x: 4.5, y: 14.5 }, { x: 4.5, y: 16 }], sign: { x: 5, y: 13.3 } },
  { id: "spears", name: "Spears", area: { x: 1, y: 17, w: 8, h: 4 }, solids: [{ x: 1, y: 17, w: 1, h: 4 }, { x: 2.5, y: 17.5, w: 1, h: 1 }, { x: 2.5, y: 19.5, w: 1, h: 1 }], trainer: { x: 7.5, y: 19 }, spots: [{ x: 5, y: 18.5 }, { x: 5, y: 20 }], sign: { x: 5, y: 17.3 } },
  { id: "swords", name: "Swords", area: { x: 1, y: 21, w: 8, h: 5 }, solids: [{ x: 1, y: 21, w: 1, h: 5 }, { x: 3, y: 22, w: 1, h: 1 }, { x: 3, y: 24, w: 1, h: 1 }], trainer: { x: 7.5, y: 23.5 }, spots: [{ x: 5, y: 22.5 }, { x: 5, y: 24.5 }], sign: { x: 5, y: 21.3 } },
  { id: "weights", name: "Axes and weights", area: { x: 31, y: 9, w: 8, h: 4 }, solids: [{ x: 38, y: 9, w: 1, h: 4 }, { x: 34, y: 10, w: 3, h: 1 }], trainer: { x: 32, y: 11 }, spots: [{ x: 35, y: 11.8 }, { x: 33.5, y: 12.3 }], sign: { x: 35, y: 9.3 } },
  { id: "climbing", name: "Ropes and nets", area: { x: 31, y: 13, w: 8, h: 5 }, solids: [{ x: 37, y: 13, w: 2, h: 5 }], trainer: { x: 32, y: 15.5 }, spots: [{ x: 35.5, y: 14.5 }, { x: 35.5, y: 16.5 }], sign: { x: 35, y: 13.3 } },
  { id: "knots", name: "Knots", area: { x: 31, y: 18, w: 8, h: 4 }, solids: [{ x: 38, y: 18, w: 1, h: 4 }, { x: 35, y: 19, w: 1, h: 1 }], trainer: { x: 32, y: 20 }, spots: [{ x: 34, y: 20.5 }, { x: 36.5, y: 20.5 }], sign: { x: 35, y: 18.3 } },
  { id: "snares", name: "Snares and traps", area: { x: 31, y: 22, w: 8, h: 4 }, solids: [{ x: 38, y: 22, w: 1, h: 4 }, { x: 34, y: 23, w: 3, h: 1 }], trainer: { x: 32, y: 24 }, spots: [{ x: 35, y: 24.5 }, { x: 33.5, y: 25 }], sign: { x: 35, y: 22.3 } },
  { id: "camouflage", name: "Camouflage", area: { x: 10, y: 24, w: 6, h: 5 }, solids: [{ x: 11, y: 27, w: 4, h: 1 }], trainer: { x: 13, y: 28.3 }, spots: [{ x: 12, y: 25.8 }, { x: 14, y: 25.8 }], sign: { x: 13, y: 24.3 } },
  { id: "edible_plants", name: "Edible plants", area: { x: 17, y: 24, w: 6, h: 5 }, solids: [{ x: 18, y: 27, w: 4, h: 1 }], trainer: { x: 20, y: 28.3 }, spots: [{ x: 19, y: 25.8 }, { x: 21, y: 25.8 }], sign: { x: 20, y: 24.3 } },
  { id: "fire_starting", name: "Fire starting", area: { x: 24, y: 24, w: 6, h: 5 }, solids: [{ x: 25, y: 27, w: 1, h: 1 }, { x: 28, y: 27, w: 1, h: 1 }], trainer: { x: 27, y: 28.3 }, spots: [{ x: 25.5, y: 25.8 }, { x: 28.5, y: 25.8 }], sign: { x: 27, y: 24.3 } },
  { id: "hand_to_hand", name: "Hand-to-hand", area: { x: 16, y: 14, w: 8, h: 5 }, solids: [], trainer: { x: 20, y: 14.5 }, spots: [{ x: 18, y: 16.5 }, { x: 22, y: 16.5 }, { x: 20, y: 17.5 }], sign: { x: 20, y: 13.6 } },
  { id: "shelter", name: "Shelter", area: { x: 12, y: 9, w: 7, h: 4 }, solids: [{ x: 13, y: 9, w: 3, h: 1.2 }], trainer: { x: 17.5, y: 10.6 }, spots: [{ x: 14, y: 11.8 }, { x: 16, y: 12.2 }], sign: { x: 15.5, y: 9.3 } },
  { id: "first_aid", name: "First aid", area: { x: 21, y: 9, w: 7, h: 4 }, solids: [{ x: 22, y: 9, w: 3, h: 1 }], trainer: { x: 26.5, y: 10.6 }, spots: [{ x: 23, y: 11.6 }, { x: 25, y: 12.2 }], sign: { x: 24.5, y: 9.3 } },
  { id: "tracking", name: "Tracking", area: { x: 10, y: 14, w: 5, h: 6 }, solids: [], trainer: { x: 12.5, y: 14.7 }, spots: [{ x: 11.5, y: 17 }, { x: 13.5, y: 18.4 }], sign: { x: 12.5, y: 13.6 } },
  { id: "swimming", name: "Swimming", area: { x: 25, y: 14, w: 5, h: 6 }, solids: [{ x: 26, y: 15, w: 3, h: 4 }], trainer: { x: 27.5, y: 19.8 }, spots: [{ x: 25.5, y: 16.5 }, { x: 29.5, y: 17.5 }], sign: { x: 27.5, y: 13.6 } },
];

/** Walls, the Gamemakers' balcony front, and every station prop. */
export const SOLIDS: readonly Rect[] = [
  { x: 0, y: 0, w: ROOM.width, h: ROOM.floorTop },
  { x: 0, y: 0, w: 1, h: ROOM.height },
  { x: ROOM.width - 1, y: 0, w: 1, h: ROOM.height },
  { x: 0, y: ROOM.height - 1, w: ROOM.width, h: 1 },
  ...STATIONS.flatMap((s) => s.solids),
];

export const PLAYER_START: Vec2 = { x: 20, y: 21 };

export type Walker = { id: string; pos: Vec2; dir: "down" | "left" | "right" | "up"; moving: boolean };
export type NpcWalker = Walker & { target: Vec2; station: TrainingStationId; idle: number; favorites: TrainingStationId[] };

export type TrainingRoomState = {
  tick: number;
  rngState: number;
  player: Walker;
  npcs: NpcWalker[];
};

const PLAYER_SPEED = 4.5 / 20;
const NPC_SPEED = 2.2 / 20;
const FOOT = { hw: 0.3, h: 0.3 };

export function blocked(pos: Vec2): boolean {
  const box = { x: pos.x - FOOT.hw, y: pos.y - FOOT.h, w: FOOT.hw * 2, h: FOOT.h };
  return SOLIDS.some((r) => box.x < r.x + r.w && box.x + box.w > r.x && box.y < r.y + r.h && box.y + box.h > r.y);
}

/** Tributes mostly train at their favourite stations (their best skills), so watching them is informative. */
function pickTarget(rng: Rng, favorites: readonly TrainingStationId[] = []): { station: TrainingStationId; target: Vec2 } {
  const favorite = favorites.length > 0 && rng.chance(0.75) ? rng.pick(favorites) : null;
  const station = STATIONS.find((s) => s.id === favorite) ?? rng.pick(STATIONS);
  const spot = rng.pick(station.spots);
  return { station: station.id, target: { x: spot.x + rng.range(-0.4, 0.4), y: spot.y + rng.range(-0.2, 0.2) } };
}

export function createTrainingRoom(
  seed: number,
  npcList: readonly (string | { id: string; favorites?: readonly TrainingStationId[] })[],
): TrainingRoomState {
  const rng = new Rng(seed);
  const npcs = npcList.map((entry) => {
    const id = typeof entry === "string" ? entry : entry.id;
    const favorites = typeof entry === "string" ? [] : [...(entry.favorites ?? [])];
    const { station, target } = pickTarget(rng, favorites);
    return { id, pos: { ...target }, target, station, favorites, dir: "down" as const, moving: false, idle: rng.int(20, 160) };
  });
  return { tick: 0, rngState: rng.getState(), player: { id: "player", pos: { ...PLAYER_START }, dir: "up", moving: false }, npcs };
}

function moveWithCollision(pos: Vec2, dx: number, dy: number): Vec2 {
  let next = { x: pos.x + dx, y: pos.y };
  if (blocked(next)) next = { ...pos };
  const withY = { x: next.x, y: next.y + dy };
  return blocked(withY) ? next : withY;
}

function dirOf(dx: number, dy: number, fallback: Walker["dir"]): Walker["dir"] {
  if (dx === 0 && dy === 0) return fallback;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? "left" : "right";
  return dy < 0 ? "up" : "down";
}

/** One 20 Hz tick of the training room. Pure. */
export function stepTrainingRoom(state: TrainingRoomState, input: { move?: Vec2 } = {}): TrainingRoomState {
  const rng = new Rng(0);
  rng.setState(state.rngState);

  const mx = input.move?.x ?? 0;
  const my = input.move?.y ?? 0;
  const len = Math.hypot(mx, my);
  const player: Walker =
    len > 0
      ? { ...state.player, pos: moveWithCollision(state.player.pos, (mx / len) * PLAYER_SPEED, (my / len) * PLAYER_SPEED), dir: dirOf(mx, my, state.player.dir), moving: true }
      : { ...state.player, moving: false };

  const npcs = state.npcs.map((npc) => {
    if (npc.idle > 0) {
      const facingStation = STATIONS.find((s) => s.id === npc.station);
      const dir = facingStation ? dirOf(facingStation.trainer.x - npc.pos.x, facingStation.trainer.y - npc.pos.y, npc.dir) : npc.dir;
      const idle = npc.idle - 1;
      if (idle === 0) return { ...npc, ...pickTarget(rng, npc.favorites), idle: 0, dir, moving: false };
      return { ...npc, idle, dir, moving: false };
    }
    const dx = npc.target.x - npc.pos.x;
    const dy = npc.target.y - npc.pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist < NPC_SPEED) return { ...npc, pos: { ...npc.target }, moving: false, idle: rng.int(60, 240) };
    // Walk the longer axis first (L-shaped paths keep tributes on the open floor).
    const stepX = Math.abs(dx) > 0.05 && (Math.abs(dx) >= Math.abs(dy) || Math.abs(dy) < 0.05) ? Math.sign(dx) * Math.min(NPC_SPEED, Math.abs(dx)) : 0;
    const stepY = stepX === 0 ? Math.sign(dy) * Math.min(NPC_SPEED, Math.abs(dy)) : 0;
    return { ...npc, pos: { x: npc.pos.x + stepX, y: npc.pos.y + stepY }, dir: dirOf(stepX, stepY, npc.dir), moving: true };
  });

  return { tick: state.tick + 1, rngState: rng.getState(), player, npcs };
}

export function nearestStation(pos: Vec2, maxDistance = 2.2): TrainingStation | null {
  let best: TrainingStation | null = null;
  let bestDist = maxDistance;
  for (const s of STATIONS) {
    const cx = Math.min(Math.max(pos.x, s.area.x), s.area.x + s.area.w);
    const cy = Math.min(Math.max(pos.y, s.area.y), s.area.y + s.area.h);
    const d = Math.hypot(pos.x - cx, pos.y - cy);
    if (d < bestDist || (d === 0 && best === null)) {
      best = s;
      bestDist = d;
    }
  }
  return best;
}

export function nearestTribute(state: TrainingRoomState, maxDistance = 1.8): NpcWalker | null {
  let best: NpcWalker | null = null;
  let bestDist = maxDistance;
  for (const npc of state.npcs) {
    const d = Math.hypot(npc.pos.x - state.player.pos.x, npc.pos.y - state.player.pos.y);
    if (d < bestDist) {
      best = npc;
      bestDist = d;
    }
  }
  return best;
}
