import { Suspense } from "react";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { PhaserGame } from "@/components/game/PhaserGame";
import { requireUser } from "@/lib/session";

export default function PlayPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Checking your papers…</p>}>
        <AuthenticatedArena />
      </Suspense>
    </main>
  );
}

async function AuthenticatedArena() {
  const user = await requireUser();
  return (
    <>
      <header className="flex items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-[0.4em] text-amber-400 uppercase">Tribute · Training arena</p>
          <h1 className="text-2xl font-semibold" data-testid="welcome">
            Welcome, {user.name}
          </h1>
        </div>
        <SignOutButton />
      </header>
      <PhaserGame />
      <p className="text-sm text-muted-foreground">
        Milestone 1 placeholder: 24 tributes wander a seeded simulation running at 20 ticks per second. You are the
        gold one.
      </p>
    </>
  );
}
