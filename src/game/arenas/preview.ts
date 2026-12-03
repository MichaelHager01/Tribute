import type { Vec2 } from "@/game/sim";
import type { ArenaMap, Landmark } from "@/game/sim/arena";

/** Timings of the pre-launch arena preview, in milliseconds. */
export const PREVIEW_TIMING = {
  /** Whole-arena overview while the landmark labels pop in. */
  overview: 3600,
  /** Delay between one landmark label and the next. */
  labelStagger: 280,
  /** Camera move from the overview down to the player's plate. */
  moveIn: 2200,
  /** Pause on the plate before the countdown starts. */
  hold: 900,
} as const;

export type ArenaPreviewPlan = {
  /** World pixels per tile. */
  tileSize: number;
  overview: { center: Vec2; zoom: number };
  plate: { center: Vec2; zoom: number };
  landmarks: (Landmark & { world: Vec2 })[];
};

/**
 * Camera path for the preview, built only from the arena's map data so every arena gets one:
 * start zoomed out far enough to fit the whole arena in the viewport, then end on the plate.
 */
export function arenaPreviewPlan(map: ArenaMap, plate: Vec2, viewport: { width: number; height: number }, tileSize: number, playZoom: number): ArenaPreviewPlan {
  const world = (p: Vec2) => ({ x: p.x * tileSize, y: p.y * tileSize });
  const zoom = Math.min(viewport.width / (map.width * tileSize), viewport.height / (map.height * tileSize));
  return {
    tileSize,
    overview: { center: { x: (map.width * tileSize) / 2, y: (map.height * tileSize) / 2 }, zoom },
    plate: { center: world(plate), zoom: playZoom },
    landmarks: map.landmarks.map((l) => ({ ...l, world: world(l.pos) })),
  };
}

/** Camera at `t` (0..1) of the move-in: zoom eases geometrically so the dive feels even. */
export function previewCameraAt(plan: ArenaPreviewPlan, t: number): { center: Vec2; zoom: number } {
  const k = Math.max(0, Math.min(1, t));
  const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const a = plan.overview;
  const b = plan.plate;
  return {
    center: { x: a.center.x + (b.center.x - a.center.x) * e, y: a.center.y + (b.center.y - a.center.y) * e },
    zoom: a.zoom * Math.pow(b.zoom / a.zoom, e),
  };
}
