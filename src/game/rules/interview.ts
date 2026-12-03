import type { InterviewAngle, InterviewScore } from "@/ai/schemas";
import { getTrait } from "@/content/traits";

export const INTERVIEW_QUESTIONS = 3;

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Re-caps AI scores whatever the provider returned (plan section 7 guardrails). */
export function capScores(scores: InterviewScore["scores"]): InterviewScore["scores"] {
  const c = (n: number) => clamp(Math.round(Number.isFinite(n) ? n : 0), 0, 10);
  return {
    charm: c(scores.charm),
    authenticity: c(scores.authenticity),
    humor: c(scores.humor),
    memorability: c(scores.memorability),
    consistency: c(scores.consistency),
  };
}

/**
 * Starting popularity (0–100): the AI scores set most of it, and fixed modifiers from age,
 * training score, and traits add a little. Server-side and capped.
 */
export function startingPopularity(input: {
  scores: InterviewScore["scores"][];
  age: number;
  trainingScore?: number | null;
  traits: readonly string[];
}): number {
  if (input.scores.length === 0) return 0;
  const perAnswer = input.scores.map((s) => {
    const c = capScores(s);
    return (c.charm + c.authenticity + c.humor + c.memorability + c.consistency) / 5;
  });
  let popularity = (perAnswer.reduce((a, b) => a + b, 0) / perAnswer.length) * 8;
  if (input.age <= 14) popularity += 6;
  if (input.trainingScore) popularity += clamp(input.trainingScore, 1, 12) - 6;
  for (const id of input.traits) popularity += getTrait(id)?.effect.popularity ?? 0;
  return clamp(Math.round(popularity), 0, 100);
}

export function dominantAngle(angles: readonly InterviewAngle[]): InterviewAngle | null {
  const counts = new Map<InterviewAngle, number>();
  for (const a of angles) counts.set(a, (counts.get(a) ?? 0) + 1);
  let best: InterviewAngle | null = null;
  for (const [angle, n] of counts) if (!best || n > counts.get(best)! || (n === counts.get(best) && angle === angles[angles.length - 1])) best = angle;
  return best;
}
