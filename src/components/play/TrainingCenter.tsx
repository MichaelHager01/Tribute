"use client";

import { PhaserGame } from "@/components/game/PhaserGame";
import type { TrainingSceneData } from "@/game/scenes/TrainingScene";

export function TrainingCenter({ data }: { data: Omit<TrainingSceneData, "fontFamily"> }) {
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-6">
      <header>
        <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">The Training Center</p>
        <h1 className="mt-2 text-2xl font-semibold">Beneath the Training Center, the Gamemakers are watching</h1>
      </header>
      <PhaserGame scene="training" data={data} />
      <p className="text-sm text-muted-foreground">
        Move with WASD or the arrow keys. Walk up to a station and press E to talk to its trainer. All 24 tributes wear the same
        training uniform; you are marked with the gold arrow.
      </p>
    </section>
  );
}
