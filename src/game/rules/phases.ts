/**
 * Order of a tribute's run (project-context "Pre-Games flow"). The private Gamemaker session
 * (milestone 3) slots in between training and the interview; backstory is a standalone step
 * until the owner picks its place.
 */
export const PHASE_ORDER = ["district", "creation", "reaping", "training", "interview", "games", "complete"] as const;

export type Phase = (typeof PHASE_ORDER)[number];

/** Phases where the tribute exists and can write or edit their backstory. */
export const BACKSTORY_PHASES: readonly Phase[] = ["reaping", "training", "interview"];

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
export const CONTINUE_ONLY_PHASES: readonly Phase[] = ["district", "reaping", "training", "interview"];
