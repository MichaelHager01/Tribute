"use client";

import type * as Phaser from "phaser";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { continuePhase, trainAtStation } from "@/app/play/actions";
import { PhaserGame } from "@/components/game/PhaserGame";
import { Button, buttonVariants } from "@/components/ui/button";
import { MAX_SKILL_LEVEL } from "@/content/skills";
import type { TrainingSceneData } from "@/game/scenes/TrainingScene";
import { costToNextLevel, STATION_SKILL } from "@/game/rules/training";
import { STATIONS, type TrainingStationId } from "@/game/sim/training-room";
import { usePhaseAction } from "./usePhaseAction";

export function TrainingCenter({
  data,
  initialSkills,
}: {
  data: Omit<TrainingSceneData, "fontFamily">;
  initialSkills: Record<string, number>;
}) {
  const gameRef = useRef<Phaser.Game | null>(null);
  const [skills, setSkills] = useState(initialSkills);
  const [hoursLeft, setHoursLeft] = useState(data.hoursLeft);
  const [selected, setSelected] = useState<TrainingStationId | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const finish = usePhaseAction();

  function train(station: TrainingStationId) {
    setMessage(null);
    startTransition(async () => {
      const result = await trainAtStation(station);
      if (!result.ok) {
        setMessage(result.error);
        return;
      }
      setSkills(result.state.skills);
      setHoursLeft(result.state.hoursLeft);
      gameRef.current?.registry.set("hoursLeft", result.state.hoursLeft);
      const name = STATIONS.find((s) => s.id === station)?.name;
      setMessage(`${name}: now level ${result.level}.`);
    });
  }

  return (
    <section className="mx-auto grid w-full max-w-6xl flex-1 gap-4 px-4 py-6 xl:grid-cols-[1fr_300px]">
      <div className="flex flex-col gap-4">
        <header className="flex items-end justify-between gap-4">
          <div>
            <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">The Training Center</p>
            <h1 className="mt-2 text-2xl font-semibold">Beneath the Training Center, the Gamemakers are watching</h1>
          </div>
          <Link href="/play/backstory" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Backstory
          </Link>
        </header>
        <PhaserGame
          scene="training"
          data={data}
          onReady={(game) => (gameRef.current = game)}
          onEvent={(event, payload) => event === "station" && setSelected(payload as TrainingStationId)}
        />
        <p className="text-sm text-muted-foreground">
          Move with WASD or the arrow keys. Walk up to a station and press E to train there, or pick a station from the list. All 24
          tributes wear the same training uniform; you are marked with the gold arrow.
        </p>
      </div>

      <aside className="flex flex-col gap-3 rounded-lg border border-stone-800 bg-stone-950/60 p-4" data-testid="training-panel">
        <div className="flex items-baseline justify-between">
          <p className="font-pixel text-[10px] tracking-widest text-amber-400 uppercase">Stations</p>
          <p className="text-sm" data-testid="hours-left">
            <span className="font-pixel text-amber-300">{hoursLeft}</span> hours left
          </p>
        </div>
        <ul className="space-y-1">
          {STATIONS.map((station) => {
            const skill = STATION_SKILL[station.id];
            const level = skills[skill] ?? 0;
            const cost = costToNextLevel(level);
            const affordable = cost !== null && cost <= hoursLeft;
            return (
              <li
                key={station.id}
                className={`flex items-center gap-2 rounded-sm px-2 py-1.5 ${selected === station.id ? "bg-amber-400/10 ring-1 ring-amber-400/50" : ""}`}
              >
                <button type="button" className="flex-1 text-left text-sm" onClick={() => setSelected(station.id)}>
                  {station.name}
                  <span className="mt-1 flex gap-0.5" aria-label={`Level ${level} of ${MAX_SKILL_LEVEL}`}>
                    {Array.from({ length: MAX_SKILL_LEVEL }, (_, i) => (
                      <span key={i} className={`h-2 w-2 rounded-[1px] ${i < level ? "bg-amber-400" : "bg-stone-800"}`} />
                    ))}
                  </span>
                </button>
                <Button
                  size="xs"
                  variant={selected === station.id ? "default" : "outline"}
                  disabled={!affordable || pending}
                  onClick={() => train(station.id)}
                  aria-label={`Train ${station.name}`}
                >
                  {cost === null ? "Max" : `${cost}h`}
                </Button>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted-foreground">Learning a new skill costs 2 hours. Each level after that costs one more hour.</p>
        {message && (
          <p role="status" className="text-sm text-amber-200">
            {message}
          </p>
        )}
        <div className="mt-auto space-y-2 border-t border-stone-800 pt-3">
          <Button className="w-full" disabled={finish.pending} onClick={() => finish.run(() => continuePhase("training"))}>
            {hoursLeft > 0 ? `Finish training (${hoursLeft}h unused)` : "Finish training"}
          </Button>
          {finish.error && <p className="text-sm text-destructive">{finish.error}</p>}
        </div>
      </aside>
    </section>
  );
}
