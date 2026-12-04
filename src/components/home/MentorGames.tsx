"use client";

import type * as Phaser from "phaser";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { arenaTrack } from "@/audio/select";
import { useSoundtrack } from "@/components/audio/Soundtrack";
import { endMentorship } from "@/app/play/home-actions";
import { PhaserGame } from "@/components/game/PhaserGame";
import { Button } from "@/components/ui/button";
import { ordinal } from "@/content/arenas";
import type { ArenaHud, ArenaSceneData } from "@/game/scenes/ArenaScene";
import { type Advice, type Gift, MENTOR_GIFTS } from "@/game/rules/progression";

const ADVICE_LABELS: Record<Advice, string> = {
  hide: "Hide",
  hunt: "Hunt",
  water: "Find water",
  avoid_cornucopia: "Avoid the Cornucopia",
};
const GIFT_LABELS: Record<Gift, string> = { food: "Food", water: "Water", medicine: "Medicine", weapon: "Weapon" };
const SPEEDS = [1, 2, 4, 8];

type MentorResult = { won: boolean; placement: number; kills: number; daysSurvived: number };

export function MentorGames({
  victorName,
  mentee,
  data,
}: {
  victorName: string;
  mentee: { id: string; name: string; district: number };
  data: Omit<ArenaSceneData, "fontFamily">;
}) {
  const router = useRouter();
  const game = useRef<Phaser.Game | null>(null);
  const [hud, setHud] = useState<ArenaHud | null>(null);
  const [speed, setSpeed] = useState(4);
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [giftsLeft, setGiftsLeft] = useState(MENTOR_GIFTS);
  const [log, setLog] = useState<string[]>([]);
  const [result, setResult] = useState<MentorResult | null>(null);
  const [awards, setAwards] = useState<{ experience: number; fame: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useSoundtrack(arenaTrack(hud, result), 1);

  const onEvent = useCallback((event: string, payload?: unknown) => {
    if (event === "hud") setHud(payload as ArenaHud);
    else if (event === "hud-message") setLog((l) => [String(payload), ...l].slice(0, 5));
    else if (event === "cannon") {
      const c = payload as { name: string; district: number };
      setLog((l) => [`Cannon: ${c.name}, District ${c.district}.`, ...l].slice(0, 5));
    } else if (event === "mentor-over") {
      const r = payload as MentorResult;
      setResult(r);
      void endMentorship({ won: r.won, placement: r.placement }).then((res) => (res.ok ? setAwards(res) : setError(res.error)));
    }
  }, []);

  function changeSpeed(s: number) {
    setSpeed(s);
    game.current?.registry.set("speed", s);
  }

  return (
    <section className="grid flex-1 gap-4 px-4 py-4 lg:grid-cols-[1fr_300px]" data-testid="mentor-games">
      <div className="flex flex-col gap-3">
        <header>
          <p className="font-pixel text-[10px] tracking-[0.3em] text-emerald-400 uppercase">Mentoring · The {ordinal(data.gamesNumber)} Hunger Games</p>
          <h1 className="mt-1 text-xl font-semibold">
            {victorName} guides {mentee.name} of District {mentee.district}
            {data.fast && <span className="font-pixel ml-3 rounded-sm bg-fuchsia-700 px-2 py-1 align-middle text-[8px] text-white">Dev fast Games</span>}
          </h1>
        </header>
        <div className="relative">
          <PhaserGame
            scene="arena"
            data={{ ...data, preview: false }}
            onEvent={onEvent}
            onReady={(g) => {
              game.current = g;
              g?.registry.set("speed", speed);
            }}
          />
          {result && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/90 p-6" data-testid="mentor-result" data-won={result.won}>
              <div className="max-w-md space-y-4 text-center">
                <p className="font-pixel text-[10px] tracking-[0.3em] text-emerald-400 uppercase">{result.won ? "Your mentee won" : "The Games are over for your mentee"}</p>
                <h2 className="font-pixel text-lg leading-relaxed text-stone-100">
                  {mentee.name} finished {ordinal(result.placement)}
                </h2>
                {awards && (
                  <p className="text-sm">
                    <span className="text-sky-300">+{awards.experience} experience</span> · <span className="text-amber-300">+{awards.fame} fame for {victorName}</span>
                  </p>
                )}
                {error && <p className="text-sm text-destructive">{error}</p>}
                <Button
                  size="lg"
                  disabled={!awards && !error}
                  onClick={() => {
                    // The main screen may be cached from an earlier visit; refetch it so the new award shows.
                    router.push("/play");
                    router.refresh();
                  }}
                >
                  Back to the main screen
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      <aside className="flex flex-col gap-4 rounded-lg border border-stone-800 bg-stone-950/60 p-4">
        <div>
          <p className="font-pixel text-[9px] tracking-widest text-emerald-400 uppercase">Your mentee</p>
          {hud ? (
            <ul className="mt-2 space-y-1 text-sm" data-testid="mentee-status">
              <li>Health {hud.hp} · Hunger {hud.hunger} · Thirst {hud.thirst}</li>
              <li>
                {hud.alive} left · Day {hud.day} · Kills {hud.kills}
              </li>
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Waiting for the gong…</p>
          )}
        </div>
        <div>
          <p className="font-pixel text-[9px] tracking-widest text-stone-300 uppercase">Speed</p>
          <div className="mt-2 flex gap-1">
            {SPEEDS.map((s) => (
              <Button key={s} size="xs" variant={speed === s ? "default" : "outline"} onClick={() => changeSpeed(s)} aria-pressed={speed === s}>
                {s}×
              </Button>
            ))}
          </div>
        </div>
        <div>
          <p className="font-pixel text-[9px] tracking-widest text-stone-300 uppercase">Advice</p>
          <div className="mt-2 grid grid-cols-2 gap-1">
            {(Object.keys(ADVICE_LABELS) as Advice[]).map((a) => (
              <Button
                key={a}
                size="xs"
                variant={advice === a ? "default" : "outline"}
                disabled={!!result}
                aria-pressed={advice === a}
                onClick={() => {
                  setAdvice(a);
                  game.current?.events.emit("mentor-advice", a);
                }}
              >
                {ADVICE_LABELS[a]}
              </Button>
            ))}
          </div>
        </div>
        <div>
          <p className="font-pixel text-[9px] tracking-widest text-stone-300 uppercase">Sponsor gifts · {giftsLeft} left</p>
          <div className="mt-2 grid grid-cols-2 gap-1">
            {(Object.keys(GIFT_LABELS) as Gift[]).map((g) => (
              <Button
                key={g}
                size="xs"
                variant="outline"
                disabled={giftsLeft === 0 || !!result}
                onClick={() => {
                  setGiftsLeft((n) => n - 1);
                  game.current?.events.emit("mentor-gift", g);
                }}
              >
                Send {GIFT_LABELS[g].toLowerCase()}
              </Button>
            ))}
          </div>
        </div>
        <ul className="space-y-1 text-xs text-stone-400" data-testid="mentor-log">
          {log.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </aside>
    </section>
  );
}
