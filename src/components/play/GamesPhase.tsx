"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";
import { setDevFastGames } from "@/app/play/actions";
import { Button } from "@/components/ui/button";
import type { OddsEntry } from "@/game/rules/odds";

/** The betting odds board shown on the morning of the Games, before the tributes rise into the arena. */
export function GamesPhase({
  odds,
  gamesTitle,
  devFastGames,
  children,
}: {
  odds: (OddsEntry & { you?: boolean })[];
  gamesTitle: string;
  devFastGames?: { available: boolean; on: boolean };
  children: ReactNode;
}) {
  const [started, setStarted] = useState(false);
  if (started) return <>{children}</>;
  const you = odds.findIndex((o) => o.you);
  return (
    <section className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-4 py-6" data-testid="odds-board">
      <header>
        <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">{gamesTitle}</p>
        <h1 className="mt-2 text-2xl font-semibold">The odds board</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The Capitol has placed its bets, based on training scores, skills, and how the crowd took each interview. You&apos;re{" "}
          <span className="text-amber-300">{ordinalRank(you + 1)}</span> favourite.
        </p>
      </header>
      <ol className="grid gap-1 rounded-lg border border-stone-800 bg-stone-950/60 p-3 sm:grid-cols-2">
        {odds.map((o, i) => (
          <li
            key={o.id}
            className={`flex items-center justify-between gap-2 rounded-sm px-2 py-1 text-sm ${o.you ? "bg-amber-400/15 ring-1 ring-amber-400" : ""}`}
            data-testid={o.you ? "odds-you" : undefined}
          >
            <span className="flex items-center gap-2">
              <span className="w-5 text-right text-xs text-muted-foreground">{i + 1}</span>
              <span>
                {o.name} <span className="text-xs text-muted-foreground">D{o.district}</span>
              </span>
            </span>
            <span className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground">score {o.trainingScore}</span>
              <span className="font-pixel w-24 text-right text-[10px] text-amber-200">{o.odds}</span>
            </span>
          </li>
        ))}
      </ol>
      {devFastGames?.available && process.env.NODE_ENV === "development" && <DevFastGamesSwitch on={devFastGames.on} />}
      <Button size="lg" className="self-center" onClick={() => setStarted(true)}>
        Rise into the arena
      </Button>
    </section>
  );
}

function ordinalRank(n: number) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `the ${n}${s}`;
}

/** Development-only switch; the server action refuses outside development too. */
function DevFastGamesSwitch({ on }: { on: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex items-center justify-between gap-4 self-center rounded-md border border-dashed border-fuchsia-600/70 bg-fuchsia-950/30 px-4 py-3" data-testid="dev-fast-games">
      <div className="text-sm">
        <span className="font-pixel mr-2 rounded-sm bg-fuchsia-700 px-1.5 py-0.5 text-[8px] text-white">DEV</span>
        <span className="font-semibold">Fast Games</span>
        <p className="mt-1 text-xs text-muted-foreground">Other tributes stay put and fall one per second, so you win in about 25 seconds. Development server only.</p>
        {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Dev fast Games"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await setDevFastGames(!on);
            if (result.ok) router.refresh();
            else setError(result.error);
          })
        }
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-fuchsia-600" : "bg-stone-700"} disabled:opacity-60`}
      >
        <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${on ? "translate-x-5" : ""}`} />
      </button>
    </div>
  );
}
