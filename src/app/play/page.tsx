import { Suspense } from "react";
import { SoundControls } from "@/components/audio/Soundtrack";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { MainScreen } from "@/components/home/MainScreen";
import { getHome } from "@/db/queries/tributes";
import { requireUser } from "@/lib/session";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col">
      <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">Checking your papers…</p>}>
        <Home />
      </Suspense>
    </main>
  );
}

async function Home() {
  const user = await requireUser();
  const home = await getHome(user.id, user.name);
  return (
    <>
      <header className="flex items-center justify-between gap-4 border-b border-stone-800 px-4 py-3">
        <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">Tribute</p>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <SoundControls />
          <span data-testid="home-welcome">Welcome, {user.name}</span>
          <SignOutButton />
        </div>
      </header>
      <MainScreen home={home} />
    </>
  );
}
