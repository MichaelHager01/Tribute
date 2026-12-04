"use client";

import { Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useSoundtrack } from "@/components/audio/Soundtrack";
import { acknowledgeAward, discardTribute, mentorWith, newTribute, sendVictorBack } from "@/app/play/home-actions";
import { PhaserGame } from "@/components/game/PhaserGame";
import { PixelPortrait } from "@/components/game/PixelPortrait";
import { Button, buttonVariants } from "@/components/ui/button";
import { appearanceSchema, type Appearance } from "@/content/appearance";
import { ordinal } from "@/content/arenas";
import { DISTRICTS } from "@/content/districts";
import type { HomeData, RosterEntry } from "@/db/queries/tributes";
import { DISTRICT_COSTS, nextMentorPayout, trophyFor } from "@/game/rules/progression";

const PHASE_LABELS: Record<string, string> = {
  district: "District declaration",
  creation: "Tribute creation",
  backstory: "Backstory",
  reaping: "The Reaping",
  training: "Training Center",
  private_session: "Private session",
  interview: "The interview",
  games: "The Games",
};

function useAction() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return {
    error,
    pending,
    run(action: () => Promise<{ ok: true } | { ok: false; error: string }>, to: string) {
      setError(null);
      startTransition(async () => {
        const r = await action();
        if (r.ok) {
          router.push(to);
          router.refresh();
        }
        else setError(r.error);
      });
    },
  };
}

function mentorPayoutLabel(mentorshipsSinceWin: number): string {
  const p = nextMentorPayout(mentorshipsSinceWin);
  return `Next mentorship pays ${p.percent}%: ${p.min.experience}–${p.max.experience} experience, ${p.min.fame}–${p.max.fame} fame`;
}

function look(entry: RosterEntry): Appearance | null {
  const parsed = appearanceSchema.safeParse(entry.appearance);
  return parsed.success ? parsed.data : null;
}

export function MainScreen({ home }: { home: HomeData }) {
  const router = useRouter();
  // Next keeps visited routes mounted but hidden and re-shows them on navigation; effects re-run
  // when the main screen becomes visible again, so refetch then to show results from elsewhere.
  useEffect(() => {
    router.refresh();
  }, [router]);
  const award = home.pendingAward;
  if (award?.kind === "victory") {
    const victor = home.victors.find((v) => v.id === award.tributeId);
    const appearance = victor ? look(victor) : null;
    if (appearance) {
      return (
        <Celebration
          award={award}
          appearance={appearance}
          totalExperience={home.experience}
          totalFame={victor?.fame ?? award.fame}
          neighbours={home.victors.filter((v) => v.id !== award.tributeId && v.district === award.district).map((v) => v.name)}
        />
      );
    }
  }
  return <Hub home={home} />;
}

function CountUp({ to, duration = 1400, testId }: { to: number; duration?: number; testId?: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setN(Math.round(to * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, duration]);
  return (
    <span data-testid={testId} data-final={to}>
      {n}
    </span>
  );
}

function Celebration({
  award,
  appearance,
  totalExperience,
  totalFame,
  neighbours,
}: {
  award: NonNullable<HomeData["pendingAward"]>;
  appearance: Appearance;
  totalExperience: number;
  totalFame: number;
  neighbours: string[];
}) {
  const router = useRouter();
  const [stage, setStage] = useState<"village" | "awards">("village");
  useSoundtrack("victory");
  const [pending, startTransition] = useTransition();
  return (
    <section className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-4 py-6" data-testid="celebration" data-stage={stage}>
      <header className="flex items-end justify-between">
        <div>
          <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">Victor of the {ordinal(award.gamesNumber)} Hunger Games</p>
          <h1 className="mt-2 text-2xl font-semibold">{award.tributeName} comes home</h1>
        </div>
        {stage === "village" && (
          <Button variant="ghost" size="sm" onClick={() => setStage("awards")}>
            Skip scene
          </Button>
        )}
      </header>
      {stage === "village" ? (
        <PhaserGame
          scene="village"
          data={{ victor: { name: award.tributeName, district: award.district, appearance }, gamesNumber: award.gamesNumber, neighbours }}
          onEvent={(e) => e === "village-complete" && setStage("awards")}
        />
      ) : (
        <div className="flex flex-col items-center gap-6 rounded-lg border border-amber-400/40 bg-amber-400/5 p-8 text-center" data-testid="award-countup">
          <PixelPortrait appearance={appearance} scale={4} label={award.tributeName} />
          <div className="grid w-full max-w-lg gap-4 sm:grid-cols-2">
            <div className="rounded-md bg-black/40 p-4">
              <p className="font-pixel text-[9px] tracking-widest text-sky-300 uppercase">Experience</p>
              <p className="font-pixel mt-3 text-3xl text-sky-200">
                +<CountUp to={award.experience} testId="award-experience" />
              </p>
              <p className="mt-2 text-xs text-muted-foreground">Account total: {totalExperience}</p>
            </div>
            <div className="rounded-md bg-black/40 p-4">
              <p className="font-pixel text-[9px] tracking-widest text-amber-300 uppercase">Fame</p>
              <p className="font-pixel mt-3 text-3xl text-amber-200">
                +<CountUp to={award.fame} testId="award-fame" />
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                {award.tributeName}&apos;s fame: {totalFame}
              </p>
            </div>
          </div>
          <Button
            size="lg"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                await acknowledgeAward();
                router.refresh();
              })
            }
          >
            Continue to the main screen
          </Button>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, help, testId, color }: { label: string; value: number; help: string; testId: string; color: string }) {
  return (
    <div className="rounded-lg border border-stone-800 bg-stone-950/60 p-4">
      <p className={`font-pixel text-[9px] tracking-widest uppercase ${color}`}>{label}</p>
      <p className="font-pixel mt-2 text-3xl" data-testid={testId}>
        {value}
      </p>
      <p className="mt-2 text-sm text-muted-foreground">{help}</p>
    </div>
  );
}

function Hub({ home }: { home: HomeData }) {
  useSoundtrack("main");
  const router = useRouter();
  const action = useAction();
  const [ack, startAck] = useTransition();
  const hasVictors = home.victors.length > 0;
  // An unfinished tribute who hasn't been reaped yet never blocks: starting anything replaces it.
  const busy = (!!home.activeRun && !home.activeRun.discardable) || !!home.mentoring;
  const blockedReason = home.mentoring
    ? `${home.mentoring.victorName} is mentoring. Finish that Games first.`
    : home.activeRun && !home.activeRun.discardable
      ? `${home.activeRun.name || "Your tribute"} is in the middle of a run. Use Continue above to finish it first.`
      : null;
  const fame = home.victors.reduce((sum, v) => sum + v.fame, 0);
  const mentorAward = home.pendingAward?.kind === "mentor" ? home.pendingAward : null;

  return (
    <section className="flex flex-1 flex-col gap-6 px-4 py-6" data-testid="main-screen">
      <div className="grid gap-4 md:grid-cols-[1fr_1fr_1.4fr]">
        <Stat label="Experience" value={home.experience} testId="experience" color="text-sky-300" help="Your account's experience. Spend it to create a new tribute from a better district." />
        <Stat label="Fame" value={fame} testId="fame" color="text-amber-300" help="Each tribute's own renown with the Capitol. It grows with every Games they survive." />
        {home.activeRun ? (
          <div className="flex flex-col justify-between gap-3 rounded-lg border border-amber-400/50 bg-amber-400/5 p-4" data-testid="active-run">
            <div>
              <p className="font-pixel text-[9px] tracking-widest text-amber-400 uppercase">{home.activeRun.victor ? "Victor back in the Games" : "Tribute in progress"}</p>
              <p className="mt-2 text-lg font-semibold">{home.activeRun.name || "Your new tribute"}</p>
              <p className="text-sm text-muted-foreground">
                District {home.activeRun.district} · {PHASE_LABELS[home.activeRun.phase] ?? home.activeRun.phase}
              </p>
            </div>
            {home.activeRun.discardable && (
              <p className="text-xs text-muted-foreground" data-testid="discard-note">
                Not reaped yet. Starting something else below replaces this tribute
                {home.activeRun.refund > 0 ? ` and refunds the ${home.activeRun.refund} experience spent on District ${home.activeRun.district}` : ""}.
              </p>
            )}
            <div className="flex gap-2">
              <Link href="/play/run" className={buttonVariants({ className: "flex-1" })}>
                Continue
              </Link>
              {home.activeRun.discardable && (
                <Button variant="outline" disabled={action.pending} onClick={() => action.run(() => discardTribute(), "/play")}>
                  Discard
                </Button>
              )}
            </div>
          </div>
        ) : home.mentoring ? (
          <div className="flex flex-col justify-between gap-3 rounded-lg border border-emerald-500/50 bg-emerald-500/5 p-4">
            <p className="text-sm">{home.mentoring.victorName} is mentoring a tribute.</p>
            <Link href="/play/mentor" className={buttonVariants()}>
              Back to the Games
            </Link>
          </div>
        ) : (
          <div className="flex flex-col justify-center rounded-lg border border-stone-800 bg-stone-950/60 p-4 text-sm text-muted-foreground">
            {hasVictors ? "Your victors are home. Choose what's next." : "No tribute yet. Create your first one below. Your first win unlocks victors and mentoring."}
          </div>
        )}
      </div>

      {mentorAward && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/50 bg-emerald-500/5 p-4" data-testid="mentor-award">
          <p className="text-sm">
            {mentorAward.tributeName} mentored {mentorAward.menteeName}, who finished {ordinal(mentorAward.menteePlacement ?? 24)}:{" "}
            <span className="text-sky-300">+{mentorAward.experience} experience</span>, <span className="text-amber-300">+{mentorAward.fame} fame</span>.
          </p>
          <Button size="sm" variant="outline" disabled={ack} onClick={() => startAck(async () => (await acknowledgeAward(), router.refresh()))}>
            Dismiss
          </Button>
        </div>
      )}

      {blockedReason && (
        <p className="rounded-md border border-amber-400/40 bg-amber-400/5 p-3 text-sm text-amber-100" data-testid="blocked-reason">
          {blockedReason}
        </p>
      )}

      {action.error && (
        <p role="status" className="text-sm text-destructive" data-testid="home-error">
          {action.error}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-3 rounded-lg border border-stone-800 bg-stone-950/60 p-4" data-testid="option-new">
          <p className="font-pixel text-[10px] tracking-widest text-amber-400 uppercase">Create a new tribute</p>
          <p className="text-sm text-muted-foreground">A free random roll from Districts 10–12, or spend experience to pick a district. Careers (1, 2, 4) cost the most.</p>
          <Button className="w-full" disabled={busy || action.pending} onClick={() => action.run(() => newTribute(), "/play/run")}>
            Free roll (District 10–12)
          </Button>
          <ul className="grid grid-cols-3 gap-1" data-testid="district-shop">
            {[...DISTRICTS]
              .sort((a, b) => DISTRICT_COSTS[a.number] - DISTRICT_COSTS[b.number])
              .map((d) => {
                const cost = DISTRICT_COSTS[d.number];
                const affordable = home.experience >= cost;
                return (
                  <li key={d.number}>
                    <button
                      type="button"
                      disabled={busy || !affordable || action.pending}
                      onClick={() => action.run(() => newTribute(d.number), "/play/run")}
                      aria-label={`District ${d.number} for ${cost} experience`}
                      title={d.industry}
                      className={`w-full rounded-sm border px-1 py-1.5 text-center text-xs ${affordable && !busy ? "border-sky-700 hover:bg-sky-900/40" : "border-stone-800 text-stone-600"}`}
                    >
                      <span className="block font-semibold">D{d.number}</span>
                      <span className="block text-[10px]">{cost} xp</span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>

        <VictorOption
          title="Play again as a victor"
          testId="option-victor"
          help="Send a living victor back into the Games to grow their fame. If they die, only that victor is lost."
          locked={!hasVictors}
          victors={home.victors}
          disabled={busy || action.pending}
          actionLabel="Send back in"
          onPick={(id) => action.run(() => sendVictorBack(id), "/play/run")}
        />
        <VictorOption
          title="Mentor a tribute"
          testId="option-mentor"
          help="A victor guides their district's next tribute from outside the arena: advice and sponsor gifts. A slight gain in experience and fame, more if the mentee does well. Never risks the victor. Unlimited, but each mentorship since the victor's last win pays half the one before; a new win resets it to 100%."
          locked={!hasVictors}
          victors={home.victors}
          disabled={busy || action.pending}
          actionLabel="Mentor"
          note={(v) => mentorPayoutLabel(v.mentorshipsSinceWin)}
          onPick={(id) => action.run(() => mentorWith(id), "/play/mentor")}
        />
      </div>

      <Roster victors={home.victors} fallen={home.fallen} />
    </section>
  );
}

function VictorOption({
  title,
  help,
  locked,
  victors,
  disabled,
  actionLabel,
  onPick,
  testId,
  note,
}: {
  title: string;
  help: string;
  locked: boolean;
  victors: RosterEntry[];
  disabled: boolean;
  actionLabel: string;
  onPick: (id: string) => void;
  testId: string;
  /** Extra line under a victor. */
  note?: (v: RosterEntry) => string | null;
}) {
  return (
    <div
      className={`space-y-3 rounded-lg border p-4 ${locked ? "border-stone-800 bg-stone-950/30 opacity-60" : "border-stone-800 bg-stone-950/60"}`}
      data-testid={testId}
      data-locked={locked}
      aria-disabled={locked}
    >
      <p className="font-pixel flex items-center gap-2 text-[10px] tracking-widest text-amber-400 uppercase">
        {locked && <Lock className="size-3" aria-hidden />}
        {title}
      </p>
      <p className="text-sm text-muted-foreground">{help}</p>
      {locked ? (
        <p className="rounded-sm bg-black/30 p-2 text-xs text-stone-400">Locked. Win a Games to get your first victor and unlock this.</p>
      ) : (
        <ul className="space-y-1">
          {victors.map((v) => {
            const extra = note?.(v) ?? null;
            return (
              <li key={v.id} className="text-sm" data-victor={v.name}>
                <div className="flex items-center justify-between gap-2">
                  <span>
                    {v.name} <span className="text-xs text-muted-foreground">D{v.district}</span>
                  </span>
                  <Button size="xs" variant="outline" disabled={disabled} onClick={() => onPick(v.id)} aria-label={`${actionLabel}: ${v.name}`}>
                    {actionLabel}
                  </Button>
                </div>
                {extra && <p className="text-xs text-muted-foreground">{extra}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function VictorHome({ victor, neighbours }: { victor: RosterEntry; neighbours: string[] }) {
  const appearance = look(victor);
  if (!appearance) return null;
  return (
    <div className="space-y-2" data-testid="victor-home" data-victor={victor.name}>
      <PhaserGame
        // The scene reads its data once, so rebuild it when the victor, fame, or wins change.
        key={`${victor.id}:${victor.fame}:${victor.wins}`}
        scene="village"
        data={{
          mode: "home",
          victor: { name: victor.name, district: victor.district, appearance },
          gamesNumber: 0,
          neighbours,
          fame: victor.fame,
          wins: victor.wins,
        }}
      />
      <p className="text-xs text-muted-foreground">
        {victor.name}&apos;s house in the District {victor.district} Victor&apos;s Village · {trophyFor(victor.fame)} trophy for {victor.fame} fame
      </p>
    </div>
  );
}

function Roster({ victors, fallen }: { victors: RosterEntry[]; fallen: RosterEntry[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(victors[0]?.id ?? null);
  const selected = victors.find((v) => v.id === selectedId) ?? victors[0];
  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <div className="rounded-lg border border-stone-800 bg-stone-950/60 p-4" data-testid="victor-roster">
        <p className="font-pixel text-[10px] tracking-widest text-amber-400 uppercase">Your victors</p>
        {victors.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No victors yet. Every tribute who wins moves into their district&apos;s Victor&apos;s Village and joins this roster.</p>
        ) : (
          <div className="mt-3 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
            <ul className="space-y-2" role="listbox" aria-label="Your victors">
              {victors.map((v) => {
                const appearance = look(v);
                const on = selected?.id === v.id;
                return (
                  <li key={v.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={on}
                      onClick={() => setSelectedId(v.id)}
                      className={`flex w-full items-center gap-3 rounded-sm p-2 text-left ${on ? "bg-amber-400/10 ring-1 ring-amber-400/60" : "bg-white/5 hover:bg-white/10"}`}
                      data-testid="victor-card"
                    >
                      {appearance && <PixelPortrait appearance={appearance} scale={1} label={v.name} />}
                      <span className="text-sm">
                        <span className="block font-semibold">
                          {v.name} <span className="text-xs font-normal text-muted-foreground">District {v.district}</span>
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          Fame <span className="text-amber-300">{v.fame}</span> · Games {v.gamesPlayed} · Wins {v.wins} · Kills {v.kills}
                        </span>
                        <span className="block text-xs text-muted-foreground">{mentorPayoutLabel(v.mentorshipsSinceWin)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {selected && (
              <VictorHome victor={selected} neighbours={victors.filter((v) => v.id !== selected.id && v.district === selected.district).map((v) => v.name)} />
            )}
          </div>
        )}
      </div>
      <div className="rounded-lg border border-stone-800 bg-stone-950/60 p-4">
        <p className="font-pixel text-[10px] tracking-widest text-stone-400 uppercase">The Fallen</p>
        {fallen.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No one yet.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm text-stone-400">
            {fallen.map((f) => (
              <li key={f.id}>
                {f.name} <span className="text-xs">D{f.district}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
