import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-16 text-center">
      <div className="space-y-3">
        <p className="font-mono text-xs tracking-[0.4em] text-amber-400 uppercase">Panem · Invite only</p>
        <h1 className="text-5xl font-bold tracking-tight sm:text-6xl">Tribute</h1>
        <p className="mx-auto max-w-md text-muted-foreground">
          You have been reaped. Train, charm the Capitol, and survive the arena.
        </p>
      </div>
      <div className="flex gap-3">
        <Link href="/sign-up" className={buttonVariants({ size: "lg" })}>
          Join with an invite
        </Link>
        <Link href="/sign-in" className={buttonVariants({ size: "lg", variant: "outline" })}>
          Sign in
        </Link>
      </div>
      <p className="max-w-sm text-xs text-muted-foreground">
        A private, non-commercial fan project. The Hunger Games belongs to Suzanne Collins and Lionsgate.
      </p>
    </main>
  );
}
