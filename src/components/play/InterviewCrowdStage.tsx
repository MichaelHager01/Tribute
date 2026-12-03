"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Appearance } from "@/content/appearance";
import type { CrowdReaction } from "@/game/interview/crowd-reaction";
import { drawStage, layoutAudience, reactionLevel, STAGE_SIZE } from "@/game/interview/stage-renderer";

const FRAME_MS = 1000 / 15;
const CALLOUT_MS = 5000;
const CALLOUT: Record<CrowdReaction["mood"], string> = {
  cheer: "BRAVO!",
  laugh: "HA HA HA!",
  gasp: "OOOH!",
  boo: "BOOOO!",
  silence: "…",
};

export type StagedReaction = CrowdReaction & { answerIndex: number; text: string };

/**
 * The interview from behind Caesar and the tribute, looking out at the Capitol audience. The crowd
 * acts out `reaction`, which is set when an answer's scores come back.
 */
export function InterviewCrowdStage({
  tribute,
  tributeName,
  question,
  answerDraft,
  reaction,
  waiting,
  meter,
}: {
  tribute: Appearance;
  tributeName: string;
  question: string | null;
  answerDraft: string;
  reaction: StagedReaction | null;
  waiting: boolean;
  meter: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const members = useMemo(() => layoutAudience(74), []);
  // A reaction already on screen when the page loads (a resumed interview) starts settled.
  const seenAnswer = useRef(reaction?.answerIndex ?? -1);
  const reactionStart = useRef(-Infinity);
  const lastTyped = useRef(0);
  const questionShownAt = useRef(0);
  const [callout, setCallout] = useState(false);
  const [level, setLevel] = useState(0);

  const live = useRef({ reaction, waiting, question });
  useEffect(() => {
    live.current = { reaction, waiting, question };
  }, [reaction, waiting, question]);

  useEffect(() => {
    lastTyped.current = performance.now();
  }, [answerDraft]);

  useEffect(() => {
    questionShownAt.current = performance.now();
  }, [question]);

  useEffect(() => {
    if (!reaction) return;
    const fresh = reaction.answerIndex > seenAnswer.current;
    seenAnswer.current = reaction.answerIndex;
    reactionStart.current = performance.now() - (fresh ? 0 : 10_000);
    if (!fresh) return;
    setCallout(true);
    const id = window.setTimeout(() => setCallout(false), CALLOUT_MS);
    return () => window.clearTimeout(id);
  }, [reaction]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let last = 0;
    let shownLevel = -1;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < FRAME_MS) return;
      last = now;
      const { reaction: r, waiting: w, question: q } = live.current;
      const lvl = r ? reactionLevel(r.intensity, now - reactionStart.current) : 0;
      const typing = now - lastTyped.current < 900;
      const speaker = w || typing ? "tribute" : q && now - questionShownAt.current < 3000 ? "caesar" : null;
      drawStage(ctx, { t: now, members, tribute, mood: r?.mood ?? null, level: lvl, speaker });
      const rounded = Math.round(lvl * 100) / 100;
      if (rounded !== shownLevel) {
        shownLevel = rounded;
        setLevel(rounded);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [members, tribute]);

  const draft = answerDraft.trim();
  const calloutSize = reaction ? 14 + Math.round(reaction.intensity * 18) : 14;

  return (
    <div
      className="relative overflow-hidden rounded-lg border-4 border-stone-800 bg-[#1b1630]"
      data-testid="interview-stage"
      data-camera="behind-tribute"
      data-mood={reaction?.mood ?? "waiting"}
      data-intensity={reaction?.intensity ?? 0}
      data-level={level}
    >
      <canvas
        ref={canvasRef}
        width={STAGE_SIZE.width}
        height={STAGE_SIZE.height}
        className="block aspect-video w-full"
        style={{ imageRendering: "pixelated" }}
        role="img"
        aria-label={`Caesar Flickerman and ${tributeName} seen from behind, facing the Capitol audience${reaction ? `. ${reaction.label}.` : ""}`}
      />

      <div className="absolute top-3 left-3 w-40 rounded-sm bg-black/60 p-2">
        <p className="font-pixel text-[8px] text-stone-300 uppercase">Audience</p>
        <div className="mt-1 h-2 w-full rounded-sm bg-stone-800">
          <div className="h-2 rounded-sm bg-amber-400 transition-all duration-700" style={{ width: `${meter}%` }} data-testid="audience-meter" />
        </div>
      </div>

      {reaction && (
        <div className="absolute top-3 right-3 max-w-[45%] rounded-sm bg-black/60 p-2 text-right" data-testid="crowd-reaction">
          <p className="font-pixel text-[8px] text-fuchsia-300 uppercase">{reaction.label}</p>
          <p className="mt-1 text-xs text-stone-200 italic">{reaction.text}</p>
        </div>
      )}

      {callout && reaction && (
        <p
          key={reaction.answerIndex}
          className="font-pixel pointer-events-none absolute top-[22%] left-1/2 -translate-x-1/2 animate-in zoom-in-50 text-amber-200 drop-shadow-[3px_3px_0_#1d1621] duration-300"
          style={{ fontSize: calloutSize }}
          data-testid="crowd-callout"
        >
          {CALLOUT[reaction.mood]}
        </p>
      )}

      {question && (
        <Bubble side="left" tone="sky" label="Caesar">
          {question}
        </Bubble>
      )}
      {(draft || waiting) && (
        <Bubble side="right" tone="amber" label={tributeName}>
          {draft || "…"}
        </Bubble>
      )}
    </div>
  );
}

function Bubble({ side, tone, label, children }: { side: "left" | "right"; tone: "sky" | "amber"; label: string; children: React.ReactNode }) {
  const pos = side === "left" ? "left-[4%]" : "right-[4%]";
  const color = tone === "sky" ? "text-sky-700" : "text-amber-700";
  return (
    <div className={`absolute bottom-[42%] ${pos} max-w-[44%] rounded-md border-2 border-[#1d1621] bg-[#f8f4e8] px-2 py-1 text-[#1d1621] shadow-[3px_3px_0_#1d1621]`}>
      <p className={`font-pixel text-[7px] uppercase ${color}`}>{label}</p>
      <p className="line-clamp-3 text-xs leading-snug">{children}</p>
    </div>
  );
}
