import { CANON_NAMES } from "@/content/canon-names";
import { backstoryQuestions } from "./backstory-details";
import { BACKGROUND_TRAITS, MAX_TRAITS } from "@/content/traits";
import { Rng, seedFromString } from "@/game/sim/rng";
import type { InterviewAngle } from "./schemas";
import type { AIProvider } from "./types";

const CAPITOL_NAMES = [
  "Octavia_V",
  "Flavius99",
  "VeniaGlitter",
  "TigrisFan",
  "Portia.Gold",
  "AureliusRex",
  "LuciaBloom",
  "Septimus_C",
  "CressidaLens",
  "Pollux.Silva",
];

const CAESAR_QUESTIONS = [
  "So, {name}, what's the first thing you noticed about the Capitol?",
  "District {district}! Tell us, what will you miss most about home?",
  "A training score of {score}! What did you show the Gamemakers?",
  "Is there someone special back in District {district} cheering for you?",
  "What do you think gives you an edge in the arena, {name}?",
  "If you win, {name}, what's the first thing you'll do?",
];

const REACTIONS = ["The crowd roars with laughter.", "A hush falls over the audience.", "Gasps ripple through the seats.", "Warm applause fills the hall.", "Scattered, polite clapping."];

const COMMENTS = [
  "I'm betting everything on this one!",
  "Did you SEE that smile?",
  "District {district} has a real contender this year.",
  "Not sure about this tribute... but I can't look away.",
  "My sponsor money is ready.",
  "Caesar loves them, I can tell.",
  "Underdog of the year, calling it now.",
  "That answer gave me chills.",
];

function rngFor(...parts: (string | number)[]) {
  return new Rng(seedFromString(parts.join("|")));
}

function fill(template: string, vars: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ""));
}

function clampScore(n: number) {
  return Math.max(0, Math.min(10, Math.round(n)));
}

export function trainingScoreQuestion(name: string, score: number): string {
  if (score >= 9) return `A training score of ${score}, ${name}! The whole Capitol wants to know: what did you show the Gamemakers?`;
  if (score <= 4) return `A training score of ${score}. Some say that's a disguise, ${name}. Are you hiding something from us?`;
  return `A training score of ${score}! Respectable. What will you do in the arena that the Gamemakers didn't see?`;
}

/** Rule-based provider used when no API key is set. Deterministic for the same input. */
export class MockAIProvider implements AIProvider {
  readonly name = "mock";

  async pickBackstoryTraits({ backstory }: { backstory: string; tributeName: string }) {
    const text = backstory.toLowerCase();
    const scored = BACKGROUND_TRAITS.map((trait) => ({
      id: trait.id,
      hits: trait.keywords.filter((k) => text.includes(k)).length,
    }))
      .filter((t) => t.hits > 0)
      .sort((a, b) => b.hits - a.hits)
      .slice(0, MAX_TRAITS);
    const claimsCanonCharacter = CANON_NAMES.some((name) =>
      new RegExp(`\\b(i am|i'm|my (sister|brother|cousin|mother|father|aunt|uncle) (is|was))\\s+${name.toLowerCase()}\\b`).test(text),
    );
    return { traitIds: scored.map((t) => t.id), claimsCanonCharacter };
  }

  async nextInterviewQuestion({ tribute, previous }: Parameters<AIProvider["nextInterviewQuestion"]>[0]) {
    const asked = new Set(previous.map((p) => p.question));
    const rng = rngFor(tribute.name, tribute.district, previous.length);
    const vars = { name: tribute.name, district: tribute.district, score: tribute.trainingScore ?? "?" };
    // Caesar opens with the backstory, asks about the training score second, then returns to the backstory.
    if (previous.length === 1 && tribute.trainingScore !== undefined) {
      const scoreQuestion = trainingScoreQuestion(tribute.name, tribute.trainingScore);
      if (!asked.has(scoreQuestion)) return { question: scoreQuestion };
    }
    const personal = backstoryQuestions(tribute.name, tribute.district, tribute.backstory).filter((q) => !asked.has(q));
    if (personal.length > 0) return { question: personal[0] };
    const usable = CAESAR_QUESTIONS.filter((q) => tribute.trainingScore !== undefined || !q.includes("{score}")).map(
      (q) => fill(q, vars),
    );
    const fresh = usable.filter((q) => !asked.has(q));
    return { question: rng.pick(fresh.length ? fresh : usable) };
  }

  async scoreInterviewAnswer({ tribute, turn }: Parameters<AIProvider["scoreInterviewAnswer"]>[0]) {
    const answer = turn.answer.trim();
    const rng = rngFor(tribute.name, turn.question, answer);
    const words = answer.split(/\s+/).filter(Boolean).length;
    const lengthScore = Math.min(10, words / 4);
    const humor = /haha|joke|funny|laugh|!/.test(answer.toLowerCase()) ? 7 : 3;
    const backstoryWords = new Set(tribute.backstory.toLowerCase().split(/\W+/).filter((w) => w.length > 4));
    const overlap = answer.toLowerCase().split(/\W+/).filter((w) => backstoryWords.has(w)).length;
    const scores = {
      charm: clampScore(3 + lengthScore / 2 + rng.range(-1, 2)),
      authenticity: clampScore(4 + overlap + rng.range(-1, 1)),
      humor: clampScore(humor + rng.range(-1, 1)),
      memorability: clampScore(lengthScore * 0.7 + rng.range(0, 3)),
      consistency: clampScore(5 + overlap * 1.5),
    };
    const angle: InterviewAngle =
      tribute.age <= 14 ? "underdog" : scores.humor >= 6 ? "charmer" : scores.authenticity >= 7 ? "tragic" : rng.pick(["fierce", "mysterious", "rebel"] as const);
    const count = rng.int(4, 6);
    const fanComments = Array.from({ length: count }, () => ({
      name: rng.pick(CAPITOL_NAMES),
      text: fill(rng.pick(COMMENTS), { district: tribute.district }),
    }));
    return { scores, crowdReaction: rng.pick(REACTIONS), fanComments, angle };
  }

  async feedHighlight({ tributeName, highlight }: Parameters<AIProvider["feedHighlight"]>[0]) {
    const rng = rngFor(tributeName, highlight.kind, highlight.description);
    return {
      fanComments: [{ name: rng.pick(CAPITOL_NAMES), text: `${tributeName}! ${highlight.description} Unbelievable!` }],
    };
  }

  async gamesRecap({ tributeName, gamesNumber, highlights }: Parameters<AIProvider["gamesRecap"]>[0]) {
    const lines = highlights.slice(0, 5).map((h) => h.description);
    return {
      recap: `Ladies and gentlemen, the ${gamesNumber}th Hunger Games will be remembered for ${tributeName}. ${lines.join(" ")}`.trim(),
    };
  }

  async fanMail({ tributeName, highlights }: Parameters<AIProvider["fanMail"]>[0]) {
    const rng = rngFor(tributeName, highlights.length);
    const moment = highlights[0]?.description ?? "your time in the arena";
    return {
      letters: [{ from: rng.pick(CAPITOL_NAMES), body: `Dearest ${tributeName}, I still think about ${moment} every single day. Your biggest fan.` }],
    };
  }
}
