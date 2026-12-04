import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { aiFor } from "@/ai/usage";
import { phaseTrack } from "@/audio/select";
import { Soundtrack, SoundControls } from "@/components/audio/Soundtrack";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { DistrictDeclaration } from "@/components/play/DistrictDeclaration";
import { ArenaGame } from "@/components/play/ArenaGame";
import { BackstoryEditor } from "@/components/play/BackstoryEditor";
import { GamesPhase } from "@/components/play/GamesPhase";
import { InterviewStage } from "@/components/play/InterviewStage";
import { PrivateSession } from "@/components/play/PrivateSession";
import { ReapingCutscene } from "@/components/play/ReapingCutscene";
import { TrainCutscene } from "@/components/play/TrainCutscene";
import { TrainingCenter } from "@/components/play/TrainingCenter";
import { TributeCreator } from "@/components/play/TributeCreator";
import { appearanceSchema, type Gender } from "@/content/appearance";
import { ordinal } from "@/content/arenas";
import { getDistrict } from "@/content/districts";
import { escortFor, mentorFor } from "@/content/escorts";
import {
  getOrCreateInterview,
  getSessionResult,
  getTrainingState,
  startGames,
  startingPopularityFor,
  trainingScoreFor,
} from "@/db/queries/run";
import { npcPopularity, oddsBoard } from "@/game/rules/odds";
import { npcSession } from "@/game/rules/private-session";
import { getActiveTribute } from "@/db/queries/tributes";
import { BACKSTORY_PHASES } from "@/game/rules/phases";
import { allianceOfferers, scoutReport } from "@/game/rules/alliances";
import { generateRoster } from "@/game/rules/roster";
import { bestSkills, stationForSkill } from "@/game/rules/training";
import { fastGamesState } from "@/lib/fast-games-server";
import { requireUser } from "@/lib/session";

export default function RunPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col">
      <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">Checking your papers…</p>}>
        <CurrentPhase />
      </Suspense>
    </main>
  );
}

async function CurrentPhase() {
  const user = await requireUser();
  const tribute = await getActiveTribute(user.id);
  if (!tribute) redirect("/play");
  const district = getDistrict(tribute.district);
  const gamesNumber = tribute.games?.gamesNumber ?? 74;
  const gamesSeed = tribute.games?.seed ?? tribute.creationSeed;
  const appearance = appearanceSchema.safeParse(tribute.appearance);
  const gender = tribute.gender as Gender;

  let screen: React.ReactNode;
  switch (tribute.currentPhase) {
    case "district":
      screen = (
        <DistrictDeclaration
          district={district.number}
          industry={district.industry}
          blurb={district.blurb}
          gamesTitle={`The ${ordinal(gamesNumber)} Hunger Games`}
        />
      );
      break;
    case "creation":
      screen = <TributeCreator district={district.number} industry={district.industry} skills={tribute.skills} />;
      break;
    case "backstory":
      screen = <BackstoryEditor step initial={tribute.backstory} initialTraits={tribute.traits} tributeName={tribute.name} />;
      break;
    case "reaping":
      screen = appearance.success && (
        <ReapingCutscene
          data={{
            player: { name: tribute.name, gender, appearance: appearance.data, district: district.number },
            gamesNumber,
            escort: escortFor(district.number, gamesNumber),
            seed: gamesSeed,
          }}
        />
      );
      break;
    case "train":
      screen = appearance.success && (
        <TrainCutscene
          data={{
            player: { name: tribute.name, gender, appearance: appearance.data, district: district.number },
            escort: escortFor(district.number, gamesNumber),
            mentor: mentorFor(district.number, gamesNumber),
            seed: gamesSeed,
          }}
        />
      );
      break;
    case "training": {
      const trainingState = await getTrainingState(tribute);
      const roster = generateRoster(gamesSeed, { district: district.number, gender });
      const answered = [...trainingState.alliances.allies, ...trainingState.alliances.declined];
      screen = appearance.success && (
        <TrainingCenter
          initialSkills={trainingState.skills}
          initialAlliances={trainingState.alliances}
          initialReports={roster.filter((r) => trainingState.scouted.includes(r.id)).map(scoutReport)}
          data={{
            player: { name: tribute.name, appearance: appearance.data, district: district.number },
            roster,
            seed: gamesSeed,
            hoursLeft: trainingState.hoursLeft,
            favorites: Object.fromEntries(
              roster.map((r) => [
                r.id,
                bestSkills(r.trainedSkills, 3)
                  .map((b) => stationForSkill(b.skill))
                  .filter((x): x is NonNullable<typeof x> => x !== null),
              ]),
            ),
            offerers: allianceOfferers(roster, gamesSeed, district.number).filter((id) => !answered.includes(id)),
            allies: trainingState.alliances.allies,
          }}
        />
      );
      break;
    }
    case "private_session": {
      const roster = generateRoster(gamesSeed, { district: district.number, gender });
      screen = appearance.success && (
        <PrivateSession
          tribute={{ name: tribute.name, district: district.number, appearance: appearance.data }}
          skills={tribute.skills}
          initial={await getSessionResult(tribute)}
          others={roster.map((r) => ({ id: r.id, name: r.name, district: r.district, appearance: r.appearance, score: npcSession(r, gamesSeed).score }))}
        />
      );
      break;
    }
    case "interview": {
      const interview = await getOrCreateInterview(tribute, await aiFor(user.id));
      screen = appearance.success && (
        <InterviewStage initial={interview} tribute={{ name: tribute.name, district: district.number, appearance: appearance.data }} />
      );
      break;
    }
    case "games": {
      const started = await startGames(tribute);
      const roster = generateRoster(started.seed, { district: district.number, gender });
      const { alliances } = await getTrainingState(tribute);
      const devFast = await fastGamesState();
      const myScore = (await trainingScoreFor(tribute)) ?? 1;
      const odds = oddsBoard([
        {
          id: "player",
          name: tribute.name,
          district: district.number,
          age: tribute.age,
          trainingScore: myScore,
          skills: tribute.skills,
          popularity: (await startingPopularityFor(tribute)) ?? 0,
        },
        ...roster.map((r) => {
          const score = npcSession(r, started.seed).score;
          return { id: r.id, name: r.name, district: r.district, age: r.age, trainingScore: score, skills: r.trainedSkills, popularity: npcPopularity(r, score, started.seed) };
        }),
      ]).map((o) => ({ ...o, you: o.id === "player" }));
      screen = appearance.success && (
        <GamesPhase odds={odds} gamesTitle={`The ${ordinal(started.gamesNumber)} Hunger Games`} devFastGames={devFast}>
          <ArenaGame
            tributeName={tribute.name}
            data={{
              seed: started.seed,
              gamesNumber: started.gamesNumber,
              fast: devFast.on,
              entrants: [
                {
                  id: "player",
                  name: tribute.name,
                  district: district.number,
                  isPlayer: true,
                  age: tribute.age,
                  build: appearance.data.build,
                  skills: tribute.skills,
                  traits: tribute.traits,
                  appearance: appearance.data,
                },
                ...roster.map((r) => ({
                  id: r.id,
                  name: r.name,
                  district: r.district,
                  isPlayer: false,
                  age: r.age,
                  build: r.appearance.build,
                  skills: r.trainedSkills,
                  personality: r.personality,
                  allied: alliances.allies.includes(r.id),
                  appearance: r.appearance,
                })),
              ],
            }}
          />
        </GamesPhase>
      );
      break;
    }
    default:
      screen = null;
  }

  return (
    <>
      <header className="flex items-center justify-between gap-4 border-b border-stone-800 px-4 py-3">
        <Link href="/play" className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase hover:text-amber-300">
          Tribute · Main screen
        </Link>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <SoundControls />
          {(BACKSTORY_PHASES as readonly string[]).includes(tribute.currentPhase) && tribute.currentPhase !== "backstory" && (
            <Link href="/play/backstory" className="underline-offset-4 hover:underline">
              Backstory
            </Link>
          )}
          <span data-testid="welcome">
            {tribute.name ? `${tribute.name} · District ${district.number}` : `Welcome, ${user.name}`}
          </span>
          <SignOutButton />
        </div>
      </header>
      {/* Keyed by Games so a later run (a victor going back in) never reuses an earlier run's screen state. */}
      <div key={`${tribute.id}:${tribute.currentGamesId}`} className="flex flex-1 flex-col" data-testid="phase" data-phase={tribute.currentPhase}>
        <Soundtrack track={phaseTrack(tribute.currentPhase)} />
        {screen || <p className="p-8 text-sm text-destructive">This tribute&apos;s saved data is incomplete.</p>}
      </div>
    </>
  );
}
