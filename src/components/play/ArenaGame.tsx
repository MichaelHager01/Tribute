"use client";

import type * as Phaser from "phaser";
import { EyeOff, Moon, Snowflake, Waves } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { finishGames } from "@/app/play/actions";
import { music } from "@/audio/engine";
import { arenaTrack } from "@/audio/select";
import { useSoundtrack } from "@/components/audio/Soundtrack";
import { PhaserGame } from "@/components/game/PhaserGame";
import { Button } from "@/components/ui/button";
import { CapitolFeedPanel, useCapitolFeed } from "./CapitolFeedPanel";
import { ordinal } from "@/content/arenas";
import type { GamesRewards } from "@/db/queries/run";
import type { ArenaHud, ArenaPreviewStage, ArenaSceneData } from "@/game/scenes/ArenaScene";
import type { GamesResult } from "@/game/sim/arena";

type Feed = { id: number; text: string; cannon?: boolean };

/** A short synthesized cannon boom (no audio files needed). */
function playCannon() {
  const fx = music().effectsOut();
  if (!fx) return;
  const { ctx } = fx;
  const now = ctx.currentTime;
  const noise = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3);
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(400, now);
  filter.frequency.exponentialRampToValueAtTime(60, now + 1);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.9, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
  src.connect(filter).connect(gain).connect(fx.out);
  src.start();
}

function Bar({ label, value, max = 100, color }: { label: string; value: number; max?: number; color: string }) {
  return (
    <div className="flex items-center gap-2" data-testid={`hud-${label.toLowerCase()}`} data-value={value}>
      <span className="font-pixel w-14 text-[8px] text-stone-200 uppercase">{label}</span>
      <div className="h-2.5 w-28 overflow-hidden rounded-[2px] border border-black/60 bg-black/50">
        <div className={`h-full ${color} transition-[width] duration-200`} style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} />
      </div>
    </div>
  );
}

/** Center-top swimming meter; turns into a drowning warning when stamina runs out. */
function SwimStatus({ hud }: { hud: ArenaHud }) {
  const pct = Math.round((hud.stamina / hud.maxStamina) * 100);
  const low = pct < 30;
  return (
    <div
      className={`font-pixel pointer-events-none absolute top-3 left-1/2 w-64 -translate-x-1/2 rounded-sm border-2 px-3 py-2 text-center ${
        hud.drowning ? "animate-pulse border-red-500 bg-[#3a0d12]/95 text-red-100" : low ? "border-amber-400 bg-[#2a1d08]/90 text-amber-100" : "border-cyan-400/80 bg-[#0c2233]/90 text-cyan-100"
      }`}
      data-testid={hud.drowning ? "hud-drowning" : "hud-swimming"}
      data-stamina={hud.stamina}
    >
      <p className="flex items-center justify-center gap-1.5 text-[9px] uppercase">
        <Waves className="size-3" aria-hidden />
        {hud.drowning ? "Drowning! Get to land" : low ? "Stamina low · head for land" : "Swimming"}
      </p>
      <div className="mt-1.5 h-2 overflow-hidden rounded-[2px] border border-black/60 bg-black/50">
        <div className={`h-full ${hud.drowning ? "bg-red-500" : low ? "bg-amber-400" : "bg-cyan-300"}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      </div>
      <p className="mt-1 text-[7px] opacity-80">{hud.drowning ? "Out of stamina: losing health every second" : `Stamina ${pct}% · no rest in the water`}</p>
    </div>
  );
}

/** Center-top sleep and cold status. */
function NightStatus({ hud }: { hud: ArenaHud }) {
  return (
    <div
      className={`font-pixel pointer-events-none absolute top-3 left-1/2 w-72 -translate-x-1/2 rounded-sm border-2 px-3 py-2 text-center ${
        hud.freezing ? "border-sky-300 bg-[#0d1b2e]/95 text-sky-100" : "border-indigo-300/80 bg-[#141433]/90 text-indigo-100"
      }`}
      data-testid={hud.asleep ? "hud-asleep" : "hud-freezing"}
      data-freezing={hud.freezing}
    >
      <p className="flex items-center justify-center gap-1.5 text-[9px] uppercase">
        {hud.asleep ? <Moon className="size-3" aria-hidden /> : <Snowflake className="size-3" aria-hidden />}
        {hud.asleep ? `Asleep${hud.tree?.phase === "top" ? " up a tree" : ""}${hud.sleepingBag ? " in your sleeping bag" : ""}` : "Freezing"}
      </p>
      <p className="mt-1 text-[7px] leading-relaxed opacity-85">
        {hud.asleep
          ? hud.freezing
            ? "No sleeping bag: the cold is costing you health. Z to get up."
            : "Resting for tomorrow's stamina. Wakes at dawn, if attacked, or on Z."
          : hud.sleepingBag
            ? "Losing health to the cold. Z to sleep in your sleeping bag."
            : "Losing health to the cold. A sleeping bag would keep you warm while you sleep."}
      </p>
    </div>
  );
}

const WEAPON_NAMES: Record<string, string> = { none: "Fists", knife: "Knife", spear: "Spear", sword: "Sword", axe: "Axe", trident: "Trident" };

export function ArenaGame({ data, tributeName }: { data: Omit<ArenaSceneData, "fontFamily">; tributeName: string }) {
  const router = useRouter();
  const [hud, setHud] = useState<ArenaHud | null>(null);
  const [feed, setFeed] = useState<Feed[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<GamesResult | null>(null);
  const [rewards, setRewards] = useState<GamesRewards | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ArenaPreviewStage | null>(null);
  const feedId = useRef(0);
  const game = useRef<Phaser.Game | null>(null);
  const onReady = useCallback((g: Phaser.Game | null) => (game.current = g), []);

  useSoundtrack(arenaTrack(hud, result), 1);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 3500);
    return () => clearTimeout(t);
  }, [message]);

  const capitol = useCapitolFeed(tributeName);
  const reportToCapitol = capitol.onArenaEvent;

  const onEvent = useCallback((event: string, payload?: unknown) => {
    reportToCapitol(event, payload);
    if (event === "hud") setHud(payload as ArenaHud);
    else if (event === "arena-preview") setPreview((payload as { stage: ArenaPreviewStage }).stage);
    else if (event === "hud-message") setMessage(String(payload));
    else if (event === "cannon") {
      const c = payload as { name: string; district: number; cause: string; isPlayer: boolean };
      playCannon();
      setFeed((f) => [{ id: ++feedId.current, text: `${c.name}, District ${c.district}. ${c.cause}.`, cannon: true }, ...f].slice(0, 6));
    } else if (event === "games-over") {
      const r = payload as GamesResult;
      setResult(r);
      void finishGames(r).then((res) => (res.ok ? setRewards(res.rewards) : setSaveError(res.error)));
    }
  }, [reportToCapitol]);

  const clock = hud ? `Day ${hud.day} · ${hud.night ? "Night" : "Day"}` : "";

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 px-4 py-4">
      <header className="flex items-end justify-between gap-4">
        <div>
          <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">The {ordinal(data.gamesNumber)} Hunger Games</p>
          <h1 className="mt-1 text-xl font-semibold">
            The arena
            {data.fast && <span className="font-pixel ml-3 rounded-sm bg-fuchsia-700 px-2 py-1 align-middle text-[8px] text-white">Dev fast Games</span>}
          </h1>
        </div>
        <p className="max-w-3xl text-xs text-muted-foreground" data-testid="arena-help">
          WASD move · Hold Shift run (uses stamina, no attacking) · Click/Space attack · 1 melee · 2 bow · E pick up, drink, fill bottle · R drink from bottle · Q eat · H use
          medicine · C climb a tree / climb down · F light a campfire (night, on dry ground; it keeps you warm but its light gives you away) · Z sleep (night only; wakes at dawn, if attacked, or on Z; up a tree it needs rope). A full night&apos;s sleep gives full
          stamina tomorrow, none gives half. Cold nights hurt unless you sleep in a sleeping bag. Water needs swimming skill: slow, no running or attacking, drains stamina, and at
          zero you drown until you reach land.
        </p>
      </header>

      <div className="relative" data-testid="arena" data-tracks={hud?.tracks ?? 0}>
        <PhaserGame scene="arena" data={data} onEvent={onEvent} onReady={onReady} />

        {(preview === "overview" || preview === "move-in") && (
          <div className="pointer-events-none absolute inset-0" data-testid="arena-preview" data-stage={preview}>
            <div className="absolute inset-x-0 top-3 flex justify-center">
              <p className="font-pixel rounded-sm border-2 border-[#c9a54a] bg-[#1d1621]/90 px-3 py-2 text-[9px] tracking-[0.2em] text-amber-200 uppercase">
                {preview === "overview" ? "The arena" : "To your plate"}
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="font-pixel pointer-events-auto absolute right-3 bottom-3 text-[9px]"
              onClick={() => game.current?.events.emit("skip-preview")}
            >
              Skip preview (Space)
            </Button>
          </div>
        )}

        {hud && (
          <>
            <div className="pointer-events-none absolute top-3 left-3 space-y-1 rounded-md bg-black/55 p-2">
              <Bar label="Health" value={hud.hp} color={hud.hp < 30 ? "bg-red-500" : "bg-red-400"} />
              <Bar label="Hunger" value={hud.hunger} color="bg-amber-400" />
              <Bar label="Thirst" value={hud.thirst} color="bg-sky-400" />
              <Bar label="Stamina" value={hud.stamina} max={hud.maxStamina} color={hud.swimming ? "bg-cyan-300" : "bg-emerald-400"} />
            </div>
            <div className="pointer-events-none absolute top-3 right-3 rounded-md bg-black/55 p-2 text-right">
              <p className="font-pixel text-[10px] text-amber-300" data-testid="hud-alive">
                {hud.alive} left
              </p>
              <p className="font-pixel mt-1 text-[8px] text-stone-300">{clock}</p>
              {hud.allies > 0 && <p className="font-pixel mt-1 text-[8px] text-emerald-400">{hud.allies} {hud.allies === 1 ? "ally" : "allies"}</p>}
              {hud.closing && <p className="font-pixel mt-1 text-[8px] text-orange-400">Fire closing in</p>}
              {hud.coldArena && hud.night && <p className="font-pixel mt-1 text-[8px] text-sky-300">Cold night</p>}
              {hud.warm && (
                <p className="font-pixel mt-1 text-[8px] text-orange-300" data-testid="hud-warm">
                  Warm by the fire
                </p>
              )}
              {hud.inFirelight && hud.phase !== "over" && (
                <p className="font-pixel mt-1 text-[8px] text-amber-300" data-testid="hud-firelight" title="Anyone can see you from far off, and cover won't hide you">
                  In firelight · visible
                </p>
              )}
              {hud.rest < 100 && (
                <p className="font-pixel mt-1 text-[8px] text-amber-300" data-testid="hud-rest" data-value={hud.rest}>
                  Tired · max stamina {hud.rest}%
                </p>
              )}
            </div>
            <div className="pointer-events-none absolute bottom-3 left-3 space-y-1 rounded-md bg-black/55 p-2 text-xs text-stone-200">
              <div className="flex gap-2" data-testid="hud-pack">
                <span className={`px-2 py-0.5 ${hud.hasBottle ? "text-sky-200" : "opacity-40"}`} data-testid="hud-bottle" data-has={hud.hasBottle} data-value={hud.water}>
                  Bottle {hud.hasBottle ? `${hud.water}/${hud.bottleSips}` : "–"}
                </span>
                <span className={`px-2 py-0.5 ${hud.rope ? "text-amber-100" : "opacity-40"}`} data-testid="hud-rope" data-has={hud.rope}>
                  Rope
                </span>
                <span className={`px-2 py-0.5 ${hud.sleepingBag ? "text-indigo-200" : "opacity-40"}`} data-testid="hud-sleeping-bag" data-has={hud.sleepingBag}>
                  Sleeping bag
                </span>
                <span className={`px-2 py-0.5 ${hud.fireStarter > 0 ? "text-orange-200" : "opacity-40"}`} data-testid="hud-fire-starter" data-value={hud.fireStarter}>
                  Fire starter {hud.fireStarter > 0 ? `×${hud.fireStarter}` : "–"}
                </span>
              </div>
              <div className="flex gap-2">
                <span className={`rounded-sm px-2 py-1 ${hud.equipped === "melee" ? "bg-amber-400/30 ring-1 ring-amber-400" : ""}`}>1 · {WEAPON_NAMES[hud.melee]}</span>
                <span className={`rounded-sm px-2 py-1 ${hud.equipped === "bow" ? "bg-amber-400/30 ring-1 ring-amber-400" : ""} ${hud.hasBow ? "" : "opacity-40"}`}>
                  2 · Bow {hud.hasBow ? `(${hud.arrows})` : ""}
                </span>
                <span className="px-2 py-1">Food {hud.food}</span>
                <span className={`px-2 py-1 ${hud.medicine > 0 ? "text-red-200" : "opacity-60"}`} data-testid="hud-medicine" data-value={hud.medicine}>
                  Kits {hud.medicine}
                </span>
                <span className="px-2 py-1">Kills {hud.kills}</span>
              </div>
            </div>
            {hud.hidden && hud.phase !== "over" && (
              <p
                className="font-pixel pointer-events-none absolute top-[4.75rem] right-3 flex items-center gap-1.5 rounded-sm border-2 border-emerald-500/80 bg-[#10241a]/90 px-2.5 py-1.5 text-[9px] text-emerald-200"
                data-testid="hud-hidden"
                data-inside={hud.tree?.phase === "top" ? "tree" : (hud.inside ?? "")}
                title={
                  hud.tree?.phase === "top"
                    ? "Only tributes right below the tree can see you, and only arrows reach you; to fight you hand to hand they have to climb up"
                    : hud.inside
                      ? "Nobody outside can see in, and arrows can't cross the entrance"
                      : "Only tributes right next to you can see you"
                }
              >
                <EyeOff className="size-3" aria-hidden />
                {hud.tree?.phase === "top"
                  ? "Hidden · in a tree"
                  : hud.inside === "cornucopia"
                    ? "Hidden · in the Cornucopia"
                    : hud.inside === "cave"
                      ? "Hidden · in the cave"
                      : "Hidden"}
              </p>
            )}
            {hud.swimming && hud.phase !== "over" && <SwimStatus hud={hud} />}
            {hud.lighting !== null && hud.phase !== "over" && (
              <div className="pointer-events-none absolute bottom-24 left-1/2 w-40 -translate-x-1/2 rounded-sm bg-black/70 px-3 py-2" data-testid="hud-lighting">
                <p className="font-pixel text-center text-[8px] text-orange-200">Lighting a fire…</p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-[2px] bg-black/60">
                  <div className="h-full bg-orange-400" style={{ width: `${Math.round(hud.lighting * 100)}%` }} />
                </div>
              </div>
            )}
            {hud.tree && hud.tree.phase !== "top" && hud.phase !== "over" && (
              <div
                className="pointer-events-none absolute bottom-24 left-1/2 w-40 -translate-x-1/2 rounded-sm bg-black/70 px-3 py-2"
                data-testid="hud-climb"
                data-phase={hud.tree.phase}
              >
                <p className="font-pixel text-center text-[8px] text-amber-200">{hud.tree.phase === "up" ? "Climbing…" : "Climbing down…"}</p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-[2px] bg-black/60">
                  <div className="h-full bg-amber-300" style={{ width: `${Math.round((hud.tree.phase === "up" ? hud.tree.progress : 1 - hud.tree.progress) * 100)}%` }} />
                </div>
              </div>
            )}
            {hud.phase !== "over" && !hud.swimming && (hud.asleep || hud.freezing) && <NightStatus hud={hud} />}
            {hud.hint && (
              <p className="font-pixel pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 rounded-sm bg-black/70 px-3 py-1.5 text-[9px] text-amber-200">{hud.hint}</p>
            )}
            {hud.phase === "countdown" && (
              <div className="pointer-events-none absolute inset-x-0 top-[12%] flex flex-col items-center gap-3" data-testid="countdown">
                <p className="font-pixel text-6xl text-amber-300 drop-shadow-[0_4px_0_rgba(0,0,0,0.8)]">{hud.countdown}</p>
                <p className="font-pixel rounded-sm bg-black/60 px-3 py-2 text-[9px] text-stone-200">Stay on your plate until the gong</p>
              </div>
            )}
          </>
        )}

        <ul className="pointer-events-none absolute right-3 bottom-3 max-w-xs space-y-1 text-right" data-testid="kill-feed">
          {feed.map((f) => (
            <li key={f.id} className="rounded-sm bg-black/60 px-2 py-1 text-xs text-stone-200">
              <span className="font-pixel mr-1 text-[8px] text-red-400">BOOM</span>
              {f.text}
            </li>
          ))}
        </ul>
        {message && (
          <p className="font-pixel pointer-events-none absolute top-24 left-1/2 max-w-md -translate-x-1/2 rounded-sm bg-black/75 px-3 py-2 text-center text-[9px] leading-relaxed text-stone-100">
            {message}
          </p>
        )}

        {result && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/90 p-6 backdrop-blur-[2px]" data-testid="games-result" data-won={result.won}>
            <div className="max-w-md space-y-4 text-center">
              {result.won ? (
                <>
                  <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">Victor</p>
                  <h2 className="font-pixel text-lg leading-relaxed text-amber-300">
                    {tributeName}, Victor of the {ordinal(data.gamesNumber)} Hunger Games
                  </h2>
                </>
              ) : (
                <>
                  <p className="font-pixel text-[10px] tracking-[0.3em] text-red-400 uppercase">Fallen</p>
                  <h2 className="font-pixel text-lg leading-relaxed text-stone-100">{tributeName}</h2>
                  <p className="text-stone-300">{result.causeOfDeath ?? "Fell in the arena"}.</p>
                </>
              )}
              <dl className="grid grid-cols-3 gap-2 text-sm">
                <div className="rounded-sm bg-white/5 p-2">
                  <dt className="text-xs text-muted-foreground">Placement</dt>
                  <dd className="font-pixel mt-1 text-amber-200">{ordinal(result.placement)}</dd>
                </div>
                <div className="rounded-sm bg-white/5 p-2">
                  <dt className="text-xs text-muted-foreground">Kills</dt>
                  <dd className="font-pixel mt-1 text-amber-200">{result.kills}</dd>
                </div>
                <div className="rounded-sm bg-white/5 p-2">
                  <dt className="text-xs text-muted-foreground">Days</dt>
                  <dd className="font-pixel mt-1 text-amber-200">{result.daysSurvived}</dd>
                </div>
              </dl>
              {rewards?.won && (
                <p className="text-sm text-amber-100">
                  +{rewards.experience} experience · +{rewards.fame} fame
                </p>
              )}
              {rewards && !rewards.won && (
                <p className="text-sm text-stone-400">
                  {rewards.victorFell
                    ? "A victor falls for good. Your account and your other victors keep everything they've earned."
                    : rewards.accountReset
                      ? "Your account's experience is lost. Your victors live on."
                      : "A cannon sounds for you. The Capitol moves on."}
                </p>
              )}
              {saveError && <p className="text-sm text-destructive">{saveError}</p>}
              <Button size="lg" disabled={!rewards && !saveError} onClick={() => {
                  router.push("/play");
                  router.refresh();
                }}>
                {result.won ? "Go home to the Victor's Village" : "Back to the main screen"}
              </Button>
            </div>
          </div>
        )}
      </div>
      <CapitolFeedPanel posts={capitol.posts} />
    </section>
  );
}
