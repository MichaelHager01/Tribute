"use client";

import type * as Phaser from "phaser";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { answerAllianceOffer, continuePhase, proposeAlliance, trainAtStation, watchTribute } from "@/app/play/actions";
import { PhaserGame } from "@/components/game/PhaserGame";
import { Button, buttonVariants } from "@/components/ui/button";
import { MAX_SKILL_LEVEL } from "@/content/skills";
import type { TrainingSceneData } from "@/game/scenes/TrainingScene";
import { type AllianceState, MAX_ALLIES, type ScoutReport } from "@/game/rules/alliances";
import { costToNextLevel, STATION_SKILL } from "@/game/rules/training";
import { STATIONS, type TrainingStationId } from "@/game/sim/training-room";
import { usePhaseAction } from "./usePhaseAction";

const OFFER_DELAY_MS = 8000;

function Pips({ level }: { level: number }) {
  return (
    <span className="mt-1 flex gap-0.5" aria-label={`Level ${level} of ${MAX_SKILL_LEVEL}`}>
      {Array.from({ length: MAX_SKILL_LEVEL }, (_, i) => (
        <span key={i} className={`h-2 w-2 rounded-[1px] ${i < level ? "bg-amber-400" : "bg-stone-800"}`} />
      ))}
    </span>
  );
}

export function TrainingCenter({
  data,
  initialSkills,
  initialAlliances,
  initialReports,
}: {
  data: Omit<TrainingSceneData, "fontFamily">;
  initialSkills: Record<string, number>;
  initialAlliances: AllianceState;
  initialReports: ScoutReport[];
}) {
  const gameRef = useRef<Phaser.Game | null>(null);
  const [skills, setSkills] = useState(initialSkills);
  const [hoursLeft, setHoursLeft] = useState(data.hoursLeft);
  const [selected, setSelected] = useState<TrainingStationId | null>(null);
  const [tab, setTab] = useState<"stations" | "tributes">("stations");
  const [reports, setReports] = useState<Record<string, ScoutReport>>(Object.fromEntries(initialReports.map((r) => [r.id, r])));
  const [alliances, setAlliances] = useState(initialAlliances);
  const [offer, setOffer] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const finish = usePhaseAction();
  const pendingOffers = useRef(data.offerers.filter((id) => !initialAlliances.allies.includes(id) && !initialAlliances.declined.includes(id)));
  const nameOf = (id: string) => data.roster.find((r) => r.id === id);

  // If the player never walks over, the first tribute looking for allies comes to them.
  useEffect(() => {
    const t = setTimeout(() => setOffer((o) => o ?? pendingOffers.current[0] ?? null), OFFER_DELAY_MS);
    return () => clearTimeout(t);
  }, []);

  function syncAllies(next: AllianceState) {
    setAlliances(next);
    gameRef.current?.registry.set("allies", next.allies);
  }

  function train(station: TrainingStationId) {
    setMessage(null);
    startTransition(async () => {
      const result = await trainAtStation(station);
      if (!result.ok) return setMessage(result.error);
      setSkills(result.state.skills);
      setHoursLeft(result.state.hoursLeft);
      gameRef.current?.registry.set("hoursLeft", result.state.hoursLeft);
      setMessage(`${STATIONS.find((s) => s.id === station)?.name}: now level ${result.level}.`);
    });
  }

  function watch(id: string) {
    setMessage(null);
    setTab("tributes");
    startTransition(async () => {
      const result = await watchTribute(id);
      if (!result.ok) return setMessage(result.error);
      setReports((r) => ({ ...r, [id]: result.result }));
      const best = result.result.best.map((b) => `${b.name} ${b.level}`).join(", ");
      setMessage(`You watch ${result.result.name} train: ${best || "nothing stands out"}.`);
    });
  }

  function propose(id: string) {
    setMessage(null);
    setTab("tributes");
    startTransition(async () => {
      const result = await proposeAlliance(id);
      if (!result.ok) return setMessage(result.error);
      syncAllies(result.alliances);
      setMessage(result.result.allied ? `${result.result.name} agrees to an alliance.` : `${result.result.name} turns you down.`);
    });
  }

  function answerOffer(id: string, accept: boolean) {
    startTransition(async () => {
      const result = await answerAllianceOffer(id, accept);
      pendingOffers.current = pendingOffers.current.filter((x) => x !== id);
      setOffer(null);
      if (!result.ok) return setMessage(result.error);
      syncAllies(result.alliances);
      setMessage(accept ? `You and ${nameOf(id)?.name} are allies.` : `You decline ${nameOf(id)?.name}'s offer.`);
    });
  }

  const offerTribute = offer ? nameOf(offer) : null;

  return (
    <section className="mx-auto grid w-full max-w-6xl flex-1 gap-4 px-4 py-6 xl:grid-cols-[1fr_320px]">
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
        <div className="relative">
          <PhaserGame
            scene="training"
            data={data}
            onReady={(game) => (gameRef.current = game)}
            onEvent={(event, payload) => {
              if (event === "station") {
                setTab("stations");
                setSelected(payload as TrainingStationId);
              } else if (event === "watch") watch(String(payload));
              else if (event === "propose") propose(String(payload));
              else if (event === "alliance-offer" && pendingOffers.current.includes(String(payload))) setOffer((o) => o ?? String(payload));
            }}
          />
          {offerTribute && (
            <div className="absolute inset-x-6 bottom-6 rounded-lg border-2 border-emerald-500/70 bg-stone-950/95 p-4 shadow-xl" data-testid="alliance-offer">
              <p className="font-pixel text-[9px] tracking-widest text-emerald-400 uppercase">Alliance offer</p>
              <p className="mt-2 text-sm">
                <span className="font-semibold">{offerTribute.name}</span> from District {offerTribute.district} sidles over between stations: &ldquo;We&apos;d last
                longer together. What do you say?&rdquo;
              </p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" disabled={pending || alliances.allies.length >= MAX_ALLIES} onClick={() => answerOffer(offerTribute.id, true)}>
                  Accept
                </Button>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => answerOffer(offerTribute.id, false)}>
                  Decline
                </Button>
              </div>
            </div>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          WASD or arrows to move. At a station press E to train. Next to a tribute press R to watch them train (you learn their best skills) or T to ask
          them to ally. Allies stay with you in the arena until only three tributes are left.
        </p>
      </div>

      <aside className="flex flex-col gap-3 rounded-lg border border-stone-800 bg-stone-950/60 p-4" data-testid="training-panel">
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-1" role="tablist">
            <Button size="xs" role="tab" aria-selected={tab === "stations"} variant={tab === "stations" ? "default" : "outline"} onClick={() => setTab("stations")}>
              Stations
            </Button>
            <Button size="xs" role="tab" aria-selected={tab === "tributes"} variant={tab === "tributes" ? "default" : "outline"} onClick={() => setTab("tributes")}>
              Tributes
            </Button>
          </div>
          <p className="text-sm" data-testid="hours-left">
            <span className="font-pixel text-amber-300">{hoursLeft}</span> hours left
          </p>
        </div>

        {tab === "stations" ? (
          <ul className="max-h-[520px] space-y-1 overflow-y-auto pr-1">
            {STATIONS.map((station) => {
              const level = skills[STATION_SKILL[station.id]] ?? 0;
              const cost = costToNextLevel(level);
              return (
                <li
                  key={station.id}
                  className={`flex items-center gap-2 rounded-sm px-2 py-1.5 ${selected === station.id ? "bg-amber-400/10 ring-1 ring-amber-400/50" : ""}`}
                >
                  <button type="button" className="flex-1 text-left text-sm" onClick={() => setSelected(station.id)}>
                    {station.name}
                    <Pips level={level} />
                  </button>
                  <Button
                    size="xs"
                    variant={selected === station.id ? "default" : "outline"}
                    disabled={cost === null || cost > hoursLeft || pending}
                    onClick={() => train(station.id)}
                    aria-label={`Train ${station.name}`}
                  >
                    {cost === null ? "Max" : `${cost}h`}
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Allies {alliances.allies.length}/{MAX_ALLIES}. Watched {Object.keys(reports).length} of {data.roster.length}.
            </p>
            <ul className="max-h-[480px] space-y-1 overflow-y-auto pr-1" data-testid="tribute-list">
              {data.roster.map((t) => {
                const report = reports[t.id];
                const ally = alliances.allies.includes(t.id);
                const asked = alliances.proposed.includes(t.id) || alliances.declined.includes(t.id);
                return (
                  <li key={t.id} className={`rounded-sm px-2 py-1.5 text-sm ${ally ? "bg-emerald-500/10 ring-1 ring-emerald-500/50" : ""}`} data-tribute={t.id}>
                    <div className="flex items-center justify-between gap-2">
                      <span>
                        {t.name} <span className="text-xs text-muted-foreground">D{t.district}</span>
                        {ally && <span className="ml-1 text-xs text-emerald-400">ally</span>}
                      </span>
                      <span className="flex gap-1">
                        {!report && (
                          <Button size="xs" variant="outline" disabled={pending} onClick={() => watch(t.id)} aria-label={`Watch ${t.name}`}>
                            Watch
                          </Button>
                        )}
                        {!ally && !asked && alliances.allies.length < MAX_ALLIES && (
                          <Button size="xs" variant="outline" disabled={pending} onClick={() => propose(t.id)} aria-label={`Ask ${t.name} to ally`}>
                            Ally?
                          </Button>
                        )}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {report ? (report.best.length ? report.best.map((b) => `${b.name} ${b.level}`).join(" · ") : "No standout skills") : "Not watched yet"}
                      {report?.career && " · Career"}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {message && (
          <p role="status" className="text-sm text-amber-200" data-testid="training-message">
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
