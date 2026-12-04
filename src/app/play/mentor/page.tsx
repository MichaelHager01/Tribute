import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SoundControls } from "@/components/audio/Soundtrack";
import { MentorGames } from "@/components/home/MentorGames";
import { getActiveMentorship } from "@/db/queries/mentor";
import { fastGamesState } from "@/lib/fast-games-server";
import { requireUser } from "@/lib/session";

export default function MentorPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col">
      <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">Taking your seat in the mentors&apos; room…</p>}>
        <Mentor />
      </Suspense>
    </main>
  );
}

async function Mentor() {
  const user = await requireUser();
  const m = await getActiveMentorship(user.id);
  if (!m) redirect("/play");
  const devFast = await fastGamesState();
  return (
    <>
      <header className="flex items-center justify-between gap-4 border-b border-stone-800 px-4 py-3">
        <Link href="/play" className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase hover:text-amber-300">
          Tribute · Main screen
        </Link>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <SoundControls />
          <span>
            {m.victor.name} mentoring {m.mentee.name}, District {m.mentee.district}
          </span>
        </div>
      </header>
      <MentorGames
        key={m.id}
        victorName={m.victor.name}
        mentee={{ id: m.mentee.id, name: m.mentee.name, district: m.mentee.district }}
        data={{
          seed: m.games.seed,
          gamesNumber: m.games.gamesNumber,
          fast: devFast.on,
          spectateId: m.mentee.id,
          entrants: m.roster.map((r) => ({
            id: r.id,
            name: r.name,
            district: r.district,
            isPlayer: false,
            age: r.age,
            build: r.appearance.build,
            skills: r.trainedSkills,
            personality: r.personality,
            appearance: r.appearance,
          })),
        }}
      />
    </>
  );
}
