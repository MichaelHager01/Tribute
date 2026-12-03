"use client";

import { useState, useTransition } from "react";
import { continuePhase, submitInterviewAnswer } from "@/app/play/actions";
import { PixelPortrait } from "@/components/game/PixelPortrait";
import { Button } from "@/components/ui/button";
import type { Appearance } from "@/content/appearance";
import type { InterviewState } from "@/db/queries/run";
import { ANSWER_MAX } from "@/game/rules/content-check";
import { INTERVIEW_QUESTIONS } from "@/game/rules/interview";
import { usePhaseAction } from "./usePhaseAction";

const CAESAR = {
  bodyType: "a",
  build: "average",
  height: "average",
  face: "round",
  hairStyle: "short",
  skinTone: "#f1d4c0",
  hairColor: "#3b6fd6",
  eyeColor: "#2b2b36",
  outfitColor: "#1e2a6b",
} as unknown as Appearance;

export function InterviewStage({
  initial,
  tribute,
}: {
  initial: InterviewState;
  tribute: { name: string; district: number; appearance: Appearance };
}) {
  const [state, setState] = useState(initial);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const enter = usePhaseAction();
  const current = state.questions[state.answers.length];
  const feed = state.feedback.flatMap((f) => f.fanComments).reverse();
  const meter = state.feedback.length
    ? Math.round(
        (state.feedback.reduce((sum, f) => sum + (f.scores ? Object.values(f.scores).reduce((a, b) => a + b, 0) / 5 : 0), 0) /
          state.feedback.length) *
          10,
      )
    : 50;

  return (
    <section className="mx-auto grid w-full max-w-6xl flex-1 gap-4 px-4 py-6 lg:grid-cols-[1fr_300px]">
      <div className="flex flex-col gap-4">
        <header>
          <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">The interview</p>
          <h1 className="mt-2 text-2xl font-semibold">An evening with Caesar Flickerman</h1>
        </header>

        <div className="relative flex items-end justify-center gap-16 overflow-hidden rounded-lg border-4 border-stone-800 bg-[linear-gradient(180deg,#1b1630_0%,#2b2050_55%,#6b2b4a_55%,#3a1a2a_100%)] px-6 pt-10 pb-4">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_30%_0%,rgba(255,230,180,0.25),transparent_45%),radial-gradient(ellipse_at_70%_0%,rgba(180,200,255,0.2),transparent_45%)]" />
          <figure className="relative flex flex-col items-center gap-2">
            <PixelPortrait appearance={CAESAR} scale={4} label="Caesar Flickerman" />
            <figcaption className="font-pixel text-[9px] text-sky-300">Caesar Flickerman</figcaption>
          </figure>
          <figure className="relative flex flex-col items-center gap-2">
            <PixelPortrait appearance={tribute.appearance} scale={4} label={tribute.name} />
            <figcaption className="font-pixel text-[9px] text-amber-300">
              {tribute.name}, District {tribute.district}
            </figcaption>
          </figure>
          <div className="absolute top-3 left-3 w-40 rounded-sm bg-black/60 p-2">
            <p className="font-pixel text-[8px] text-stone-300 uppercase">Audience</p>
            <div className="mt-1 h-2 w-full rounded-sm bg-stone-800">
              <div className="h-2 rounded-sm bg-amber-400 transition-all duration-700" style={{ width: `${meter}%` }} data-testid="audience-meter" />
            </div>
          </div>
        </div>

        <ol className="space-y-3" data-testid="transcript">
          {state.answers.map((a, i) => (
            <li key={i} className="space-y-1 rounded-lg border border-stone-800 bg-stone-950/60 p-3 text-sm">
              <p>
                <span className="font-semibold text-sky-300">Caesar:</span> {state.questions[i]}
              </p>
              <p>
                <span className="font-semibold text-amber-300">{tribute.name}:</span> {a}
              </p>
              <p className="text-xs text-muted-foreground italic">{state.feedback[i]?.reaction}</p>
            </li>
          ))}
        </ol>

        {!state.done && current && (
          <form
            className="space-y-2 rounded-lg border border-sky-900 bg-sky-950/30 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              startTransition(async () => {
                const result = await submitInterviewAnswer(answer);
                if (result.ok) {
                  setState(result.state);
                  setAnswer("");
                } else setError(result.error);
              });
            }}
          >
            <p className="text-xs text-muted-foreground">
              Question {state.answers.length + 1} of {INTERVIEW_QUESTIONS}
            </p>
            <p className="text-lg" data-testid="question">
              <span className="font-semibold text-sky-300">Caesar:</span> {current}
            </p>
            <textarea
              aria-label="Your answer"
              value={answer}
              maxLength={ANSWER_MAX}
              onChange={(e) => setAnswer(e.target.value)}
              rows={3}
              className="w-full rounded-md border border-stone-700 bg-stone-950 p-3 outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
              placeholder="Answer the crowd…"
            />
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {answer.length}/{ANSWER_MAX}
              </span>
              <Button type="submit" disabled={pending || !answer.trim()}>
                {pending ? "The crowd is reacting…" : "Answer"}
              </Button>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </form>
        )}

        {state.done && (
          <div className="space-y-3 rounded-lg border border-amber-400/40 bg-amber-400/5 p-4 text-center" data-testid="interview-result">
            <p className="font-pixel text-[10px] tracking-widest text-amber-400 uppercase">Starting popularity</p>
            <p className="font-pixel text-4xl text-amber-300">{state.startingPopularity}</p>
            {state.angle && <p className="text-sm text-muted-foreground">The Capitol sees you as the {state.angle}.</p>}
            <Button size="lg" disabled={enter.pending} onClick={() => enter.run(() => continuePhase("interview"))}>
              {enter.pending ? "Rising into the arena…" : "Enter the arena"}
            </Button>
            {enter.error && <p className="text-sm text-destructive">{enter.error}</p>}
          </div>
        )}
      </div>

      <aside className="flex max-h-[720px] flex-col gap-2 rounded-lg border border-stone-800 bg-stone-950/60 p-4">
        <p className="font-pixel text-[10px] tracking-widest text-amber-400 uppercase">Capitol Feed</p>
        {feed.length === 0 && <p className="text-sm text-muted-foreground">The Capitol is waiting to hear from you.</p>}
        <ul className="space-y-2 overflow-y-auto" data-testid="capitol-feed">
          {feed.map((c, i) => (
            <li key={i} className="text-sm">
              <span className="font-semibold text-fuchsia-300">@{c.name}</span> {c.text}
            </li>
          ))}
        </ul>
      </aside>
    </section>
  );
}
