import type { InterviewScore } from "@/ai/schemas";
import { capScores } from "@/game/rules/interview";

export const CROWD_MOODS = ["cheer", "laugh", "gasp", "boo", "silence"] as const;
export type CrowdMood = (typeof CROWD_MOODS)[number];

export type CrowdReaction = {
  mood: CrowdMood;
  /** 0–1: how much of the hall joins in and how big they move. */
  intensity: number;
  label: string;
};

// Checked in order, so "roars with laughter" reads as a laugh, not a cheer.
const MOOD_WORDS: [CrowdMood, RegExp][] = [
  ["boo", /\bboo|jeer|hiss|heckl|groan|catcall|disapprov/],
  ["laugh", /laugh|chuckl|giggl|cackl|howl|snicker|guffaw/],
  ["gasp", /gasp|shock|stun|horrif|stunned|\bo+h+\b/],
  ["silence", /hush|silen|quiet|still|pin drop|speechless|not a sound/],
  ["cheer", /cheer|roar|applau|clap|whoop|ovation|scream|stomp|on their feet|adore/],
];
const LUKEWARM = /scattered|polite|lukewarm|tepid|smattering|half-hearted|thin\b/;

/** Average of the five capped answer scores, 0–1. */
export function answerStrength(scores: InterviewScore["scores"] | undefined): number {
  if (!scores) return 0.5;
  const c = capScores(scores);
  return (c.charm + c.authenticity + c.humor + c.memorability + c.consistency) / 50;
}

/**
 * Turns the crowd reaction and scores the interview already returned into something the stage can
 * act out. The reaction text picks the mood; the score scales it. A flop the text only calls
 * lukewarm (or doesn't describe at all) is booed.
 */
export function crowdReactionFor(reaction: string, scores?: InterviewScore["scores"]): CrowdReaction {
  const text = reaction.toLowerCase();
  const strength = answerStrength(scores);
  let mood = MOOD_WORDS.find(([, re]) => re.test(text))?.[0];
  const lukewarm = LUKEWARM.test(text);

  let label: string | undefined;
  if (!mood) mood = strength >= 0.6 ? "cheer" : strength >= 0.4 ? "silence" : "boo";
  else if (mood === "cheer" && lukewarm && strength < 0.4) {
    mood = "boo";
    label = "The clapping turns to boos";
  }

  let intensity = 0.15 + strength * 0.85;
  if (lukewarm) intensity *= 0.5;
  if (mood === "boo") intensity = 0.25 + (1 - strength) * 0.75;
  return { mood, intensity: Math.round(Math.max(0.1, Math.min(1, intensity)) * 100) / 100, label: label ?? MOOD_LABEL[mood] };
}

export const MOOD_LABEL: Record<CrowdMood, string> = {
  cheer: "The crowd cheers",
  laugh: "The crowd laughs",
  gasp: "The crowd gasps",
  boo: "The crowd boos",
  silence: "The hall goes silent",
};
