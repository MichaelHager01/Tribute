import { getDistrict } from "@/content/districts";
import { isCombatSkill } from "@/content/skills";
import { Rng, seedFromString } from "@/game/sim/rng";
import type { RosterTribute } from "./roster";

export type OddsInput = {
  id: string;
  name: string;
  district: number;
  age: number;
  trainingScore: number;
  skills: Record<string, number>;
  popularity: number;
};

export type OddsEntry = OddsInput & { probability: number; odds: string };

/** Starting popularity for the other 23, from templates rather than AI calls (plan 4.7). */
export function npcPopularity(t: RosterTribute, trainingScore: number, gamesSeed: number): number {
  const rng = new Rng(gamesSeed ^ seedFromString(`popularity:${t.id}`));
  return Math.max(0, Math.min(100, Math.round(rng.range(20, 55) + trainingScore * 3 + (t.age <= 14 ? 6 : 0))));
}

function rating(e: OddsInput): number {
  const combat = Math.max(0, ...Object.entries(e.skills).filter(([s]) => isCombatSkill(s)).map(([, l]) => l));
  const total = Object.values(e.skills).reduce((a, b) => a + b, 0);
  return e.trainingScore + combat * 0.8 + total * 0.15 + e.popularity / 20 + (getDistrict(e.district).career ? 1 : 0) + (e.age >= 16 ? 0.5 : 0);
}

function niceOdds(probability: number): string {
  const against = (1 - probability) / probability;
  if (against < 1) return `${Math.max(1, Math.round(1 / against))} to 1 on`;
  const steps = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500];
  const n = steps.find((s) => s >= against) ?? 500;
  return `${n} to 1`;
}

/** Betting odds for all 24 tributes, favourites first. Training scores weigh most. */
export function oddsBoard(entries: OddsInput[]): OddsEntry[] {
  const weights = entries.map((e) => Math.exp(rating(e) / 2.2));
  const sum = weights.reduce((a, b) => a + b, 0);
  return entries
    .map((e, i) => ({ ...e, probability: weights[i] / sum, odds: niceOdds(weights[i] / sum) }))
    .sort((a, b) => b.probability - a.probability);
}
