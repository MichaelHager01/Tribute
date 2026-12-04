"use client";

import { useState } from "react";
import { continuePhase } from "@/app/play/actions";
import { useSoundtrack } from "@/components/audio/Soundtrack";
import { PhaserGame } from "@/components/game/PhaserGame";
import { Button } from "@/components/ui/button";
import type { TrainSceneData } from "@/game/scenes/TrainScene";
import { usePhaseAction } from "./usePhaseAction";

export function TrainCutscene({ data }: { data: Omit<TrainSceneData, "fontFamily"> }) {
  const [done, setDone] = useState(false);
  const { run, error, pending } = usePhaseAction();
  useSoundtrack("train");

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-4 py-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">The Capitol train</p>
          <h1 className="mt-2 text-2xl font-semibold">Bound for the Capitol</h1>
        </div>
        {!done && (
          <Button variant="ghost" size="sm" onClick={() => setDone(true)}>
            Skip scene
          </Button>
        )}
      </header>
      <PhaserGame scene="train" data={data} className="aspect-[3/2]" onEvent={(e) => e === "train-complete" && setDone(true)} />
      <p className="text-sm text-muted-foreground">Click or press Space to speed up the dialogue.</p>
      {done && (
        <div className="flex flex-col items-center gap-2">
          <Button size="lg" disabled={pending} onClick={() => run(() => continuePhase("train"))}>
            {pending ? "Pulling into the station…" : "Arrive at the Training Center"}
          </Button>
          {error && (
            <p role="status" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
