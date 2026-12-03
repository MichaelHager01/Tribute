"use client";

import { useEffect, useRef } from "react";

/** Client-only host for Phaser. Phaser touches `window` on import, so it loads inside the effect. */
export function PhaserGame({ seed = 74 }: { seed?: number }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let game: { destroy: (removeCanvas: boolean) => void } | undefined;

    import("@/game/createGame").then(({ createGame }) => {
      if (cancelled || !containerRef.current) return;
      game = createGame(containerRef.current, seed);
    });

    return () => {
      cancelled = true;
      game?.destroy(true);
    };
  }, [seed]);

  return (
    <div
      ref={containerRef}
      data-testid="phaser-game"
      className="aspect-[4/3] w-full overflow-hidden rounded-lg border-4 border-stone-800 bg-stone-950 shadow-xl"
    />
  );
}
