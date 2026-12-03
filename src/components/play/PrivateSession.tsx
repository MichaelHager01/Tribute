"use client";

import { useEffect, useState, useTransition } from "react";
import { continuePhase, demonstrateForGamemakers } from "@/app/play/actions";
import { PixelPortrait } from "@/components/game/PixelPortrait";
import { Button } from "@/components/ui/button";
import type { Appearance } from "@/content/appearance";
import { MAX_SKILL_LEVEL, SKILLS } from "@/content/skills";
import type { SessionResult } from "@/db/queries/run";
import { usePhaseAction } from "./usePhaseAction";

export type BroadcastEntry = { id: string; name: string; district: number; appearance: Appearance; score: number };

type Stage = "choose" | "narration" | "score" | "broadcast";

function ScoreBadge({ score, big = false }: { score: number; big?: boolean }) {
  const color = score >= 9 ? "text-amber-300" : score >= 6 ? "text-stone-100" : "text-stone-400";
  return <span className={`font-pixel ${big ? "text-6xl" : "text-lg"} ${color}`}>{score}</span>;
}

export function PrivateSession({
  tribute,
  skills,
  others,
  initial,
}: {
  tribute: { name: string; district: number; appearance: Appearance };
  skills: Record<string, number>;
  others: BroadcastEntry[];
  initial: SessionResult | null;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [bold, setBold] = useState(false);
  const [result, setResult] = useState<SessionResult | null>(initial);
  const [stage, setStage] = useState<Stage>(initial ? "broadcast" : "choose");
  const [lines, setLines] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const next = usePhaseAction();

  useEffect(() => {
    if (stage !== "narration" || !result) return;
    if (lines >= result.narration.length) {
      const t = setTimeout(() => setStage("score"), 900);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setLines((n) => n + 1), lines === 0 ? 300 : 1500);
    return () => clearTimeout(t);
  }, [stage, lines, result]);

  const ordered = [...SKILLS].sort((a, b) => (skills[b.id] ?? 0) - (skills[a.id] ?? 0));

  function toggle(id: string) {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 2 ? [...p, id] : [p[1], id]));
  }

  function begin() {
    setError(null);
    startTransition(async () => {
      const r = await demonstrateForGamemakers(picked, bold);
      if (!r.ok) return setError(r.error);
      setResult(r.result);
      setLines(0);
      setStage("narration");
    });
  }

  const all: (BroadcastEntry & { you?: boolean })[] = result
    ? [...others, { id: "player", name: tribute.name, district: tribute.district, appearance: tribute.appearance, score: result.score, you: true }].sort(
        (a, b) => a.district - b.district || a.name.localeCompare(b.name),
      )
    : others;

  return (
    <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6" data-testid="private-session" data-stage={stage}>
      <header>
        <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">Private session</p>
        <h1 className="mt-2 text-2xl font-semibold">Fifteen minutes alone with the Gamemakers</h1>
      </header>

      {(stage === "choose" || stage === "narration" || stage === "score") && (
        <div className="relative overflow-hidden rounded-lg border-4 border-stone-800 bg-[linear-gradient(180deg,#2b2f3a_0%,#2b2f3a_18%,#4a2a4f_18%,#4a2a4f_38%,#c9a54a_38%,#c9a54a_39%,#22252d_39%,#22252d_46%,#7d828a_46%)] px-6 pt-6 pb-4">
          <div className="flex justify-center gap-6 opacity-90">
            {["#5b2a7a", "#6a3d8a", "#4b2366"].map((robe, i) => (
              <PixelPortrait
                key={robe}
                scale={2}
                label="A Gamemaker"
                appearance={{
                  ...tribute.appearance,
                  hairStyle: (["short", "bun", "curly"] as const)[i],
                  hairColor: (["#7c7c84", "#d9b56a", "#1c1714"] as const)[i],
                  skinTone: (["#eac0a0", "#f6d7c0", "#80502f"] as const)[i],
                  build: (["sturdy", "slight", "average"] as const)[i],
                  outfitColor: robe,
                } as unknown as Appearance}
              />
            ))}
          </div>
          <div className="mt-6 flex items-end justify-center gap-8">
            <PixelPortrait appearance={tribute.appearance} scale={4} label={tribute.name} />
            {stage !== "choose" && result && (
              <div className="mb-6 max-w-md space-y-2 rounded-md bg-black/70 p-4 text-sm leading-relaxed" data-testid="session-narration">
                {result.narration.slice(0, lines).map((l, i) => (
                  <p key={i} className={i === lines - 1 ? "text-stone-100" : "text-stone-400"}>
                    {l}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {stage === "choose" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
          <div className="rounded-lg border border-stone-800 bg-stone-950/60 p-4">
            <p className="text-sm text-muted-foreground">Pick one or two skills to show them. Your best skills will impress the most.</p>
            <ul className="mt-3 grid gap-1 sm:grid-cols-2">
              {ordered.map((s) => {
                const level = skills[s.id] ?? 0;
                const on = picked.includes(s.id);
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(s.id)}
                      className={`flex w-full items-center justify-between rounded-sm px-2 py-1.5 text-left text-sm ${on ? "bg-amber-400/15 ring-1 ring-amber-400" : "hover:bg-white/5"}`}
                    >
                      <span>{s.name}</span>
                      <span className="flex gap-0.5">
                        {Array.from({ length: MAX_SKILL_LEVEL }, (_, i) => (
                          <span key={i} className={`h-2 w-2 rounded-[1px] ${i < level ? "bg-amber-400" : "bg-stone-800"}`} />
                        ))}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="flex flex-col gap-3 rounded-lg border border-stone-800 bg-stone-950/60 p-4">
            <label className="flex cursor-pointer items-start gap-3 rounded-md border border-fuchsia-800/60 bg-fuchsia-950/30 p-3 text-sm">
              <input type="checkbox" checked={bold} onChange={(e) => setBold(e.target.checked)} className="mt-1 accent-fuchsia-500" />
              <span>
                <span className="font-semibold">Make a bold move.</span> Grab their attention. It could push your score very high or very low, and the
                Capitol will hear about it either way.
              </span>
            </label>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button className="mt-auto" size="lg" disabled={picked.length === 0 || pending} onClick={begin}>
              {pending ? "Entering the gym…" : "Begin the session"}
            </Button>
          </div>
        </div>
      )}

      {stage === "score" && result && (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-amber-400/40 bg-amber-400/5 p-6 text-center" data-testid="session-score">
          <p className="font-pixel text-[10px] tracking-widest text-amber-400 uppercase">Your training score</p>
          <ScoreBadge score={result.score} big />
          <Button onClick={() => setStage("broadcast")}>Watch the scores on TV</Button>
        </div>
      )}

      {stage === "broadcast" && result && (
        <div className="space-y-4">
          <div className="rounded-xl border-8 border-stone-700 bg-[radial-gradient(ellipse_at_top,#1c2a4a,#0b1020)] p-4 shadow-[inset_0_0_40px_rgba(0,0,0,0.8)]" data-testid="score-broadcast">
            <div className="flex items-center justify-between">
              <p className="font-pixel text-[10px] tracking-widest text-sky-300 uppercase">Capitol TV · Training scores</p>
              <p className="font-pixel text-[9px] text-red-400">● Live</p>
            </div>
            <p className="mt-2 text-sm text-stone-300">
              &ldquo;And now, the scores the Gamemakers have given each of this year&apos;s tributes,&rdquo; says Claudius Templesmith.
            </p>
            <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {all.map((t) => (
                <li
                  key={t.id}
                  className={`flex items-center gap-2 rounded-sm px-2 py-1 ${"you" in t && t.you ? "bg-amber-400/20 ring-2 ring-amber-400" : "bg-white/5"}`}
                  data-testid={"you" in t && t.you ? "broadcast-you" : undefined}
                >
                  <PixelPortrait appearance={t.appearance} scale={1} label={t.name} />
                  <span className="flex-1 truncate text-xs">
                    <span className="block truncate text-stone-100">{t.name}</span>
                    <span className="text-stone-400">District {t.district}</span>
                  </span>
                  <ScoreBadge score={t.score} />
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col items-center gap-2">
            <Button size="lg" disabled={next.pending} onClick={() => next.run(() => continuePhase("private_session"))}>
              {next.pending ? "Heading to the stylists…" : "Continue to the interview"}
            </Button>
            {next.error && <p className="text-sm text-destructive">{next.error}</p>}
          </div>
        </div>
      )}
    </section>
  );
}
