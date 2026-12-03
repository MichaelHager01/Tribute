import { Suspense } from "react";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { DistrictDeclaration } from "@/components/play/DistrictDeclaration";
import { ReapingCutscene } from "@/components/play/ReapingCutscene";
import { TrainingCenter } from "@/components/play/TrainingCenter";
import { TributeCreator } from "@/components/play/TributeCreator";
import { appearanceSchema, type Gender } from "@/content/appearance";
import { ordinal } from "@/content/arenas";
import { getDistrict } from "@/content/districts";
import { escortFor } from "@/content/escorts";
import { getOrCreateActiveTribute } from "@/db/queries/tributes";
import { generateRoster } from "@/game/rules/roster";
import { requireUser } from "@/lib/session";

export default function PlayPage() {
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
  const tribute = await getOrCreateActiveTribute(user.id, user.name);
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
    default:
      screen = appearance.success && (
        <TrainingCenter
          data={{
            player: { name: tribute.name, appearance: appearance.data, district: district.number },
            roster: generateRoster(gamesSeed, { district: district.number, gender }),
            seed: gamesSeed,
          }}
        />
      );
  }

  return (
    <>
      <header className="flex items-center justify-between gap-4 border-b border-stone-800 px-4 py-3">
        <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">Tribute</p>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span data-testid="welcome">
            {tribute.name ? `${tribute.name} · District ${district.number}` : `Welcome, ${user.name}`}
          </span>
          <SignOutButton />
        </div>
      </header>
      <div className="flex flex-1 flex-col" data-testid="phase" data-phase={tribute.currentPhase}>
        {screen || <p className="p-8 text-sm text-destructive">This tribute&apos;s saved data is incomplete.</p>}
      </div>
    </>
  );
}
