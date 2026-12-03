/**
 * Order of a tribute's run (project-context "Pre-Games flow"). Later phases are listed so the
 * flow is complete; only the first four have screens so far.
 */
export const PHASE_ORDER = [
  "district",
  "creation",
  "reaping",
  "training",
  "private_session",
  "interview",
  "games",
  "complete",
] as const;

export type Phase = (typeof PHASE_ORDER)[number];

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

/** Phases a player can finish with a plain "continue" (no form data to validate). */
export const CONTINUE_ONLY_PHASES: readonly Phase[] = ["district", "reaping"];
