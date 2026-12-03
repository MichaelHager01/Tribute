"use client";

import { useEffect, useRef } from "react";
import type { Appearance } from "@/content/appearance";
import { paintBuffer } from "@/game/render/pixel-buffer";
import { type Direction, type Outfit, OVERWORLD_SIZE, PORTRAIT_SIZE, renderOverworld, renderPortrait } from "@/game/render/tribute-sprite";

export function PixelPortrait({
  appearance,
  scale = 6,
  className,
  label,
}: {
  appearance: Appearance;
  scale?: number;
  className?: string;
  label?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    paintBuffer(ctx, renderPortrait(appearance), scale);
  }, [appearance, scale]);
  return (
    <canvas
      ref={ref}
      width={PORTRAIT_SIZE.width * scale}
      height={PORTRAIT_SIZE.height * scale}
      className={className}
      style={{ imageRendering: "pixelated" }}
      role="img"
      aria-label={label ?? "Tribute portrait"}
    />
  );
}

export function PixelOverworld({
  appearance,
  outfit,
  direction,
  frame = 0,
  scale = 3,
}: {
  appearance: Appearance;
  outfit: Outfit;
  direction: Direction;
  frame?: number;
  scale?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    paintBuffer(ctx, renderOverworld(appearance, outfit, direction, frame), scale);
  }, [appearance, outfit, direction, frame, scale]);
  return (
    <canvas
      ref={ref}
      width={OVERWORLD_SIZE.width * scale}
      height={OVERWORLD_SIZE.height * scale}
      style={{ imageRendering: "pixelated" }}
      aria-hidden
    />
  );
}
