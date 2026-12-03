"use client";

import type * as Phaser from "phaser";
import { useEffect, useRef } from "react";
import type { SceneName } from "@/game/createGame";

/** Client-only host for Phaser. Phaser touches `window` on import, so it loads inside the effect. */
export function PhaserGame({
  scene = "arena",
  data = {},
  onEvent,
  onReady,
  className = "aspect-[4/3]",
}: {
  scene?: SceneName;
  data?: object;
  onEvent?: (event: string, payload?: unknown) => void;
  onReady?: (game: Phaser.Game | null) => void;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onEventRef = useRef(onEvent);
  const onReadyRef = useRef(onReady);
  const dataRef = useRef(data);

  useEffect(() => {
    onEventRef.current = onEvent;
    onReadyRef.current = onReady;
  }, [onEvent, onReady]);

  useEffect(() => {
    let cancelled = false;
    let game: Phaser.Game | undefined;

    import("@/game/createGame").then(({ createGame }) => {
      if (cancelled || !containerRef.current) return;
      game = createGame(containerRef.current, scene, dataRef.current, (event, payload) => {
        // Exposed for tests and screenshots, which wait on dialogue instead of timers.
        if (event === "dialogue-line" && containerRef.current) containerRef.current.dataset.lastLine = String(payload);
        onEventRef.current?.(event, payload);
      });
      onReadyRef.current?.(game);
    });

    return () => {
      cancelled = true;
      onReadyRef.current?.(null);
      game?.destroy(true);
    };
  }, [scene]);

  return (
    <div
      ref={containerRef}
      data-testid="phaser-game"
      data-scene={scene}
      className={`w-full overflow-hidden rounded-lg border-4 border-stone-800 bg-stone-950 shadow-xl ${className}`}
    />
  );
}
