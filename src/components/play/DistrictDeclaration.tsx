"use client";

import { useEffect, useState } from "react";
import { continuePhase } from "@/app/play/actions";
import { Button } from "@/components/ui/button";
import { STARTING_DISTRICTS } from "@/content/districts";
import { usePhaseAction } from "./usePhaseAction";

export function DistrictDeclaration({
  district,
  industry,
  blurb,
  gamesTitle,
}: {
  district: number;
  industry: string;
  blurb: string;
  gamesTitle: string;
}) {
  const [shown, setShown] = useState<number>(STARTING_DISTRICTS[0]);
  const [revealed, setRevealed] = useState(false);
  const { run, error, pending } = usePhaseAction();

  useEffect(() => {
    // A district bought with experience isn't rolled, so there's nothing to spin.
    if (!(STARTING_DISTRICTS as readonly number[]).includes(district)) {
      const t = setTimeout(() => {
        setShown(district);
        setRevealed(true);
      }, 400);
      return () => clearTimeout(t);
    }
    let i = 0;
    const spin = setInterval(() => {
      i++;
      setShown(STARTING_DISTRICTS[i % STARTING_DISTRICTS.length]);
    }, 110);
    const stop = setTimeout(() => {
      clearInterval(spin);
      setShown(district);
      setRevealed(true);
    }, 2200);
    return () => {
      clearInterval(spin);
      clearTimeout(stop);
    };
  }, [district]);

  return (
    <section className="relative flex flex-1 flex-col items-center justify-center gap-8 overflow-hidden px-6 py-12 text-center">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(212,160,23,0.18),transparent_60%)]" />
      <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">{gamesTitle}</p>
      <h1 className="font-pixel text-sm leading-loose text-stone-300 sm:text-base">The Capitol declares your district</h1>
      <div
        data-testid="district-number"
        data-revealed={revealed}
        className={`font-pixel rounded-sm border-4 px-10 py-8 text-6xl transition-all duration-500 sm:text-7xl ${
          revealed ? "scale-110 border-amber-400 bg-stone-900 text-amber-300 shadow-[0_0_60px_rgba(212,160,23,0.45)]" : "border-stone-700 bg-stone-950 text-stone-500"
        }`}
      >
        {shown}
      </div>
      <div className={`max-w-md space-y-3 transition-opacity duration-700 ${revealed ? "opacity-100" : "opacity-0"}`}>
        <h2 className="font-pixel text-base text-stone-100">District {district}</h2>
        <p className="text-sm tracking-widest text-amber-200/80 uppercase">{industry}</p>
        <p className="text-stone-400">{blurb}</p>
        <Button size="lg" className="mt-4" disabled={!revealed || pending} onClick={() => run(() => continuePhase("district"))}>
          {pending ? "Preparing…" : "Create your tribute"}
        </Button>
        {error && (
          <p role="status" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
