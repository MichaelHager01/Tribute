"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { continuePhase, submitBackstory } from "@/app/play/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { BACKGROUND_TRAITS, MAX_TRAITS } from "@/content/traits";
import { BACKSTORY_MAX } from "@/game/rules/content-check";
import { usePhaseAction } from "./usePhaseAction";

const PROMPTS = [
  "Who is your family?",
  "What is life like in your district?",
  "What are you good at?",
  "What is your district token?",
  "Why should the crowd remember you?",
];

export function BackstoryEditor({
  initial,
  initialTraits,
  tributeName,
  step = false,
}: {
  initial: string;
  initialTraits: string[];
  tributeName: string;
  /** Shown as the backstory phase (with a continue button) rather than the later edit page. */
  step?: boolean;
}) {
  const [text, setText] = useState(initial);
  const [traits, setTraits] = useState(initialTraits);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const next = usePhaseAction();
  const hasSaved = saved || (initial.trim().length > 0 && text === initial);

  return (
    <section className="mx-auto grid w-full max-w-5xl flex-1 gap-6 px-4 py-6 lg:grid-cols-[1fr_300px]">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          setSaved(false);
          startTransition(async () => {
            const result = await submitBackstory(text);
            if (result.ok) {
              setTraits(result.traits);
              setSaved(true);
            } else setError(result.error);
          });
        }}
      >
        <header>
          <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">Backstory</p>
          <h1 className="mt-2 text-2xl font-semibold">Who was {tributeName} before the Reaping?</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Caesar Flickerman will ask about it in your interview. The Capitol reads it and picks up to {MAX_TRAITS} background traits, each with a small bonus.
          </p>
        </header>
        <ul className="flex flex-wrap gap-2 text-xs text-stone-400">
          {PROMPTS.map((p) => (
            <li key={p} className="rounded-sm border border-stone-800 px-2 py-1">
              {p}
            </li>
          ))}
        </ul>
        <Label htmlFor="backstory" className="sr-only">
          Backstory
        </Label>
        <textarea
          id="backstory"
          value={text}
          maxLength={BACKSTORY_MAX}
          onChange={(e) => {
            setText(e.target.value);
            setSaved(false);
          }}
          rows={12}
          className="min-h-64 w-full rounded-lg border border-stone-800 bg-stone-950/70 p-4 leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
          placeholder="My mother runs the orchard pickers' kitchen..."
        />
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>
            {text.length}/{BACKSTORY_MAX}
          </span>
          <div className="flex gap-2">
            {!step && (
              <Link href="/play/run" className={buttonVariants({ variant: "ghost" })}>
                Back
              </Link>
            )}
            <Button type="submit" variant={step && hasSaved ? "outline" : "default"} disabled={pending || !text.trim()}>
              {pending ? "The Capitol is reading…" : "Save backstory"}
            </Button>
            {step && (
              <Button type="button" disabled={!hasSaved || next.pending} onClick={() => next.run(() => continuePhase("backstory"))}>
                {next.pending ? "Heading to the square…" : "Continue to the Reaping"}
              </Button>
            )}
          </div>
        </div>
        {(error ?? next.error) && (
          <p role="status" className="text-sm text-destructive">
            {error ?? next.error}
          </p>
        )}
      </form>

      <aside className="space-y-3 rounded-lg border border-stone-800 bg-stone-950/60 p-4" data-testid="traits">
        <p className="font-pixel text-[10px] tracking-widest text-amber-400 uppercase">Background traits</p>
        {saved && <p className="text-xs text-emerald-400">Saved.</p>}
        {traits.length === 0 ? (
          <p className="text-sm text-muted-foreground">No traits yet. Mention what your tribute does, like hunting, climbing, or swimming.</p>
        ) : (
          <ul className="space-y-2">
            {traits.map((id) => {
              const trait = BACKGROUND_TRAITS.find((t) => t.id === id);
              return (
                <li key={id} className="rounded-sm border border-amber-400/40 bg-amber-400/5 p-2">
                  <p className="text-sm font-medium">{trait?.name}</p>
                  <p className="text-xs text-muted-foreground">{trait?.description}</p>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </section>
  );
}
