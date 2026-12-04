import Link from "next/link";
import { Suspense } from "react";
import { Soundtrack } from "@/components/audio/Soundtrack";
import { BackstoryEditor } from "@/components/play/BackstoryEditor";
import { buttonVariants } from "@/components/ui/button";
import { getActiveTribute } from "@/db/queries/tributes";
import { BACKSTORY_PHASES } from "@/game/rules/phases";
import { requireUser } from "@/lib/session";

export default function BackstoryPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col">
      <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">Opening your file…</p>}>
        <Backstory />
      </Suspense>
    </main>
  );
}

async function Backstory() {
  const user = await requireUser();
  const tribute = await getActiveTribute(user.id);
  if (!tribute || !(BACKSTORY_PHASES as readonly string[]).includes(tribute.currentPhase)) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-muted-foreground">Create your tribute first, then come back to write their backstory.</p>
        <Link href="/play/run" className={buttonVariants()}>
          Back to the game
        </Link>
      </div>
    );
  }
  return (
    <>
      <Soundtrack track="creation" />
      <BackstoryEditor initial={tribute.backstory} initialTraits={tribute.traits} tributeName={tribute.name} />
    </>
  );
}
