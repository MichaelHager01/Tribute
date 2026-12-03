/**
 * Order of a tribute's run (project-context "Pre-Games flow"). The private Gamemaker session
 * (milestone 3) slots in between training and the interview.
 */
export const PHASE_ORDER = ["district", "creation", "backstory", "reaping", "training", "interview", "games", "complete"] as const;

export type Phase = (typeof PHASE_ORDER)[number];

/** Phases where the backstory can be written or edited; it's locked once the interview starts. */
export const BACKSTORY_PHASES: readonly Phase[] = ["backstory", "reaping", "training"];

export function isPhase(value: string): value is Phase {
  return (PHASE_ORDER as readonly string[]).includes(value);
}

export function nextPhase(current: Phase): Phase | null {
  const i = PHASE_ORDER.indexOf(current);
  return i >= 0 && i < PHASE_ORDER.length - 1 ? PHASE_ORDER[i + 1] : null;
}

/** Phases only move forward one step at a time; skipping or going back is rejected. */
export function canAdvance(from: Phase, to: Phase): boolean {
  return nextPhase(from) === to;
}

/** Phases a player finishes with a plain "continue"; the server checks any extra conditions. */
export const CONTINUE_ONLY_PHASES: readonly Phase[] = ["district", "backstory", "reaping", "training", "interview"];
