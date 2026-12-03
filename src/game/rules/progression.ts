import { STARTING_DISTRICTS } from "@/content/districts";

/**
 * Experience cost to pick a district for a new tribute (project-context "Progression change").
 * The free option is a random roll from Districts 10–12; naming one of those costs a little,
 * and costs rise toward the Career districts 1, 2, and 4.
 */
export const DISTRICT_COSTS: Record<number, number> = {
  12: 50,
  11: 50,
  10: 50,
  9: 150,
  8: 200,
  7: 250,
  6: 300,
  5: 400,
  3: 500,
  4: 700,
  2: 850,
  1: 1000,
};

export function districtCost(district: number): number {
  const cost = DISTRICT_COSTS[district];
  if (cost === undefined) throw new Error(`Unknown district ${district}`);
  return cost;
}

export function isFreeRollDistrict(district: number): boolean {
  return (STARTING_DISTRICTS as readonly number[]).includes(district);
}

/** Experience and fame for winning a Games. Experience goes to the account, fame to the victor. */
export function victoryAwards(input: { kills: number; daysSurvived: number; popularity: number | null }) {
  return {
    experience: 150 + input.kills * 25 + input.daysSurvived * 10,
    fame: 25 + input.kills * 10 + Math.round((input.popularity ?? 0) / 4),
  };
}

/** Mentoring is a slight gain, more if the mentee does well. It never risks the victor. */
export function mentorAwards(input: { placement: number; won: boolean }) {
  let experience = 30;
  let fame = 10;
  if (input.placement <= 3) {
    experience += 20;
    fame += 10;
  }
  if (input.won) {
    experience += 60;
    fame += 25;
  }
  return { experience, fame };
}

export const MENTOR_GIFTS = 3;
export const ADVICE = ["hide", "hunt", "water", "avoid_cornucopia"] as const;
export type Advice = (typeof ADVICE)[number];
export const GIFTS = ["food", "water", "medicine", "weapon"] as const;
export type Gift = (typeof GIFTS)[number];

export function levelFor(experience: number): number {
  return 1 + Math.floor(experience / 200);
}

/**
 * Mentoring is unlimited, but each mentorship since the victor's last win pays half the previous
 * one: 100%, 50%, 25%, ... A new victory resets the victor to 100%.
 */
export function mentorMultiplier(mentorshipsSinceWin: number): number {
  return 1 / 2 ** Math.max(0, mentorshipsSinceWin);
}

/** Awards for a mentorship at a given step since the last win, rounded down. */
export function decayedMentorAwards(input: { placement: number; won: boolean; mentorshipsSinceWin: number }) {
  const full = mentorAwards(input);
  const m = mentorMultiplier(input.mentorshipsSinceWin);
  return { experience: Math.floor(full.experience * m), fame: Math.floor(full.fame * m) };
}

/** What the next mentorship can pay, from a poor finish to a win. Shown on the main screen. */
export function nextMentorPayout(mentorshipsSinceWin: number) {
  return {
    percent: Math.round(mentorMultiplier(mentorshipsSinceWin) * 1000) / 10,
    min: decayedMentorAwards({ placement: 24, won: false, mentorshipsSinceWin }),
    max: decayedMentorAwards({ placement: 1, won: true, mentorshipsSinceWin }),
  };
}

export type Trophy = "bronze" | "silver" | "gold";

/** The trophy on a victor's lawn grows with their fame. */
export function trophyFor(fame: number): Trophy {
  if (fame >= 150) return "gold";
  if (fame >= 60) return "silver";
  return "bronze";
}

/** A new tribute that hasn't reached the Reaping yet can be discarded without losing anything. */
export const DISCARDABLE_PHASES = ["district", "creation", "backstory"] as const;

export function isDiscardableRun(status: string, phase: string): boolean {
  return status === "in_progress" && (DISCARDABLE_PHASES as readonly string[]).includes(phase);
}
