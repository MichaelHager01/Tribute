import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { InterviewAngle, InterviewScore } from "@/ai/schemas";
import type { AIProvider } from "@/ai/types";
import type { SkillId } from "@/content/skills";
import { db } from "@/db";
import { ARENAS, DEFAULT_ARENA } from "@/content/arenas";
import { getDistrict } from "@/content/districts";
import { games, gamesResults, interviews, profiles, tributes, training } from "@/db/schema";
import { capScores, dominantAngle, INTERVIEW_QUESTIONS, startingPopularity } from "@/game/rules/interview";
import { BOLD_MOVE_FAME, sessionNarration, sessionSeed, trainingScore } from "@/game/rules/private-session";
import { trainSkill, TRAINING_HOURS, hoursSpent } from "@/game/rules/training";
import type { Gender } from "@/content/appearance";
import { type AllianceState, EMPTY_ALLIANCES } from "@/game/rules/alliances";
import { generateRoster, type RosterTribute } from "@/game/rules/roster";
import { levelFor, mentorshipsAfterWin, victoryAwards } from "@/game/rules/progression";
import { activeRunWhere, type ActiveTribute } from "./tributes";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function lockActive(tx: Tx, userId: string) {
  const [row] = await tx
    .select()
    .from(tributes)
    .where(activeRunWhere(userId))
    .for("update");
  return row ?? null;
}

// --- Backstory ------------------------------------------------------------------------------

export async function saveBackstory(tributeId: string, backstory: string, traits: string[]) {
  await db.update(tributes).set({ backstory, traits }).where(eq(tributes.id, tributeId));
}

// --- Training -------------------------------------------------------------------------------

export type TrainingState = {
  hoursPerSkill: Record<string, number>;
  hoursLeft: number;
  skills: Record<string, number>;
  scouted: string[];
  alliances: AllianceState;
};

export async function getTrainingState(tribute: ActiveTribute): Promise<TrainingState> {
  const [row] = tribute.currentGamesId
    ? await db
        .select()
        .from(training)
        .where(and(eq(training.tributeId, tribute.id), eq(training.gamesId, tribute.currentGamesId)))
    : [];
  const hoursPerSkill = row?.hoursPerSkill ?? {};
  return {
    hoursPerSkill,
    hoursLeft: TRAINING_HOURS - hoursSpent(hoursPerSkill),
    skills: tribute.skills,
    scouted: row?.scouted ?? [],
    alliances: row?.alliances ?? EMPTY_ALLIANCES,
  };
}

type SocialChange<T> = { ok: true; scouted?: string[]; alliances?: AllianceState; result: T } | { ok: false; error: string };

/**
 * Applies a scouting or alliance change for the tribute in training. `change` gets the saved
 * state plus the server-generated roster and returns what to store.
 */
export async function changeTrainingSocial<T>(
  userId: string,
  change: (ctx: {
    tribute: typeof tributes.$inferSelect;
    roster: RosterTribute[];
    gamesSeed: number;
    scouted: string[];
    alliances: AllianceState;
  }) => SocialChange<T>,
): Promise<{ ok: true; result: T; scouted: string[]; alliances: AllianceState } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const tribute = await lockActive(tx, userId);
    if (!tribute || tribute.currentPhase !== "training" || !tribute.currentGamesId) return { ok: false as const, error: "Training is over for this tribute." };
    const [game] = await tx.select({ seed: games.seed }).from(games).where(eq(games.id, tribute.currentGamesId));
    const [row] = await tx
      .select()
      .from(training)
      .where(and(eq(training.tributeId, tribute.id), eq(training.gamesId, tribute.currentGamesId)));
    const scouted = row?.scouted ?? [];
    const alliances = row?.alliances ?? EMPTY_ALLIANCES;
    const roster = generateRoster(game.seed, { district: tribute.district, gender: tribute.gender as Gender });
    const out = change({ tribute, roster, gamesSeed: game.seed, scouted, alliances });
    if (!out.ok) return out;
    const next = { scouted: out.scouted ?? scouted, alliances: out.alliances ?? alliances };
    await tx
      .insert(training)
      .values({ tributeId: tribute.id, gamesId: tribute.currentGamesId, ...next })
      .onConflictDoUpdate({ target: [training.tributeId, training.gamesId], set: next });
    return { ok: true as const, result: out.result, ...next };
  });
}

export async function trainForUser(
  userId: string,
  skill: SkillId,
): Promise<{ ok: true; state: TrainingState; level: number } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const tribute = await lockActive(tx, userId);
    if (!tribute || tribute.currentPhase !== "training" || !tribute.currentGamesId) {
      return { ok: false as const, error: "Training is over for this tribute." };
    }
    const [row] = await tx
      .select()
      .from(training)
      .where(and(eq(training.tributeId, tribute.id), eq(training.gamesId, tribute.currentGamesId)));
    const result = trainSkill(tribute.skills, row?.hoursPerSkill ?? {}, skill);
    if (!result.ok) return result;
    await tx
      .insert(training)
      .values({ tributeId: tribute.id, gamesId: tribute.currentGamesId, hoursPerSkill: result.hoursPerSkill })
      .onConflictDoUpdate({ target: [training.tributeId, training.gamesId], set: { hoursPerSkill: result.hoursPerSkill } });
    await tx.update(tributes).set({ skills: result.skills }).where(eq(tributes.id, tribute.id));
    return {
      ok: true as const,
      level: result.level,
      state: {
        hoursPerSkill: result.hoursPerSkill,
        hoursLeft: result.hoursLeft,
        skills: result.skills,
        scouted: row?.scouted ?? [],
        alliances: row?.alliances ?? EMPTY_ALLIANCES,
      },
    };
  });
}

// --- Interview ------------------------------------------------------------------------------

export type InterviewFeedback = {
  reaction: string;
  fanComments: { name: string; text: string }[];
  angle?: InterviewAngle;
  scores?: InterviewScore["scores"];
};

export type InterviewState = {
  questions: string[];
  answers: string[];
  feedback: InterviewFeedback[];
  done: boolean;
  startingPopularity: number | null;
  angle: InterviewAngle | null;
};

function toState(row: typeof interviews.$inferSelect): InterviewState {
  return {
    questions: row.questions,
    answers: row.answers,
    feedback: row.crowdReactions.map((r, i) => ({ ...r, angle: r.angle as InterviewAngle | undefined, scores: row.aiScores[i] })),
    done: row.answers.length >= INTERVIEW_QUESTIONS,
    startingPopularity: row.startingPopularity,
    angle: row.angle,
  };
}

function tributeContext(t: typeof tributes.$inferSelect, trainingScore?: number | null) {
  return { name: t.name, district: t.district, age: t.age, backstory: t.backstory, trainingScore: trainingScore ?? undefined };
}

async function savedTrainingScore(tx: Tx | typeof db, tributeId: string, gamesId: string): Promise<number | null> {
  const [row] = await tx
    .select({ score: training.trainingScore })
    .from(training)
    .where(and(eq(training.tributeId, tributeId), eq(training.gamesId, gamesId)));
  return row?.score ?? null;
}

// --- Private Gamemaker session ---------------------------------------------------------------

export type SessionResult = { score: number; demonstrated: string[]; boldMove: boolean; narration: string[] };

export async function getSessionResult(tribute: ActiveTribute): Promise<SessionResult | null> {
  if (!tribute.currentGamesId) return null;
  const [row] = await db
    .select()
    .from(training)
    .where(and(eq(training.tributeId, tribute.id), eq(training.gamesId, tribute.currentGamesId)));
  if (!row || row.trainingScore === null) return null;
  const input = {
    skills: tribute.skills,
    build: (tribute.appearance.build ?? "average") as "slight" | "average" | "sturdy",
    traits: tribute.traits,
    demonstrated: row.privateSessionChoices.skills,
    boldMove: row.privateSessionChoices.boldMove,
    career: getDistrict(tribute.district).career,
  };
  return { score: row.trainingScore, demonstrated: input.demonstrated, boldMove: input.boldMove, narration: sessionNarration(input, row.trainingScore) };
}

/** Runs the private session once; the score is computed and stored server-side. */
export async function runPrivateSession(
  userId: string,
  demonstrated: string[],
  boldMove: boolean,
): Promise<{ ok: true; result: SessionResult } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const tribute = await lockActive(tx, userId);
    if (!tribute || tribute.currentPhase !== "private_session" || !tribute.currentGamesId) return { ok: false as const, error: "The session is over." };
    const where = and(eq(training.tributeId, tribute.id), eq(training.gamesId, tribute.currentGamesId));
    const [row] = await tx.select().from(training).where(where);
    if (row?.trainingScore != null) return { ok: false as const, error: "You've already had your session." };
    const [game] = await tx.select({ seed: games.seed }).from(games).where(eq(games.id, tribute.currentGamesId));
    const input = {
      skills: tribute.skills,
      build: (tribute.appearance.build ?? "average") as "slight" | "average" | "sturdy",
      traits: tribute.traits,
      demonstrated,
      boldMove,
      career: getDistrict(tribute.district).career,
    };
    const score = trainingScore(input, sessionSeed(game.seed, tribute.id));
    const values = { privateSessionChoices: { skills: demonstrated, boldMove }, trainingScore: score };
    await tx
      .insert(training)
      .values({ tributeId: tribute.id, gamesId: tribute.currentGamesId, ...values })
      .onConflictDoUpdate({ target: [training.tributeId, training.gamesId], set: values });
    // A bold move wins the crowd's attention either way (plan 4.6).
    if (boldMove) await tx.update(tributes).set({ fame: sql`${tributes.fame} + ${BOLD_MOVE_FAME}` }).where(eq(tributes.id, tribute.id));
    return { ok: true as const, result: { score, demonstrated, boldMove, narration: sessionNarration(input, score) } };
  });
}

/** Returns the interview for the current Games, creating it with Caesar's first question. */
export async function getOrCreateInterview(tribute: ActiveTribute, ai: AIProvider): Promise<InterviewState> {
  if (!tribute.currentGamesId) throw new Error("Tribute has no Games");
  const where = and(eq(interviews.tributeId, tribute.id), eq(interviews.gamesId, tribute.currentGamesId));
  const [existing] = await db.select().from(interviews).where(where);
  if (existing) return toState(existing);
  const score = await savedTrainingScore(db, tribute.id, tribute.currentGamesId);
  const { question } = await ai.nextInterviewQuestion({ tribute: tributeContext(tribute, score), previous: [] });
  await db.insert(interviews).values({ tributeId: tribute.id, gamesId: tribute.currentGamesId, questions: [question] }).onConflictDoNothing();
  const [row] = await db.select().from(interviews).where(where);
  return toState(row);
}

export async function answerInterview(
  userId: string,
  answer: string,
  ai: AIProvider,
): Promise<{ ok: true; state: InterviewState } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const tribute = await lockActive(tx, userId);
    if (!tribute || tribute.currentPhase !== "interview" || !tribute.currentGamesId) {
      return { ok: false as const, error: "The interview is over." };
    }
    const where = and(eq(interviews.tributeId, tribute.id), eq(interviews.gamesId, tribute.currentGamesId));
    const [row] = await tx.select().from(interviews).where(where);
    if (!row || row.answers.length >= INTERVIEW_QUESTIONS || row.questions.length !== row.answers.length + 1) {
      return { ok: false as const, error: "Caesar isn't waiting on an answer." };
    }
    const question = row.questions[row.answers.length];
    const score = await savedTrainingScore(tx, tribute.id, tribute.currentGamesId);
    const context = tributeContext(tribute, score);
    const result = await ai.scoreInterviewAnswer({ tribute: context, turn: { question, answer } });
    const scores = capScores(result.scores);
    const answers = [...row.answers, answer];
    const aiScores = [...row.aiScores, scores];
    const crowdReactions = [...row.crowdReactions, { reaction: result.crowdReaction, fanComments: result.fanComments.slice(0, 6), angle: result.angle }];
    const questions = [...row.questions];
    let popularity: number | null = null;
    let angle: InterviewAngle | null = null;
    if (answers.length < INTERVIEW_QUESTIONS) {
      const previous = answers.map((a, i) => ({ question: questions[i], answer: a }));
      questions.push((await ai.nextInterviewQuestion({ tribute: context, previous })).question);
    } else {
      popularity = startingPopularity({ scores: aiScores, age: tribute.age, trainingScore: score, traits: tribute.traits });
      angle = dominantAngle(crowdReactions.map((r) => r.angle as InterviewAngle));
    }
    const [updated] = await tx
      .update(interviews)
      .set({ questions, answers, aiScores, crowdReactions, startingPopularity: popularity, angle })
      .where(where)
      .returning();
    return { ok: true as const, state: toState(updated) };
  });
}

export async function interviewComplete(tribute: ActiveTribute): Promise<boolean> {
  if (!tribute.currentGamesId) return false;
  const [row] = await db
    .select({ n: interviews.startingPopularity })
    .from(interviews)
    .where(and(eq(interviews.tributeId, tribute.id), eq(interviews.gamesId, tribute.currentGamesId)));
  return row?.n !== null && row?.n !== undefined;
}

// --- The Games ------------------------------------------------------------------------------

/** Marks the Games as started. A Games drawn for an arena that isn't built yet is held in the 74th. */
export async function startGames(tribute: ActiveTribute): Promise<{ gamesNumber: number; seed: number }> {
  if (!tribute.currentGamesId || !tribute.games) throw new Error("Tribute has no Games");
  const built = ARENAS.find((a) => a.id === tribute.games!.arenaId)?.built;
  await db
    .update(games)
    .set({
      status: "in_progress",
      startedAt: sql`coalesce(${games.startedAt}, now())`,
      ...(built ? {} : { arenaId: DEFAULT_ARENA.id, gamesNumber: DEFAULT_ARENA.gamesNumber }),
    })
    .where(eq(games.id, tribute.currentGamesId));
  return { gamesNumber: built ? tribute.games.gamesNumber : DEFAULT_ARENA.gamesNumber, seed: tribute.games.seed };
}

export type GamesRewards = { won: boolean; experience: number; fame: number; accountReset: boolean; victorFell: boolean };

/**
 * Records the player's Games. Single-player results are computed in the browser (plan 8.4);
 * the server bounds-checks them and applies the owner's progression rules:
 * - a win adds account experience and the victor's own fame, and queues the Village cutscene;
 * - a new tribute's death wipes the account's experience (victors are kept);
 * - a returning victor's death moves only that victor to the Fallen.
 */
export async function finishGamesForUser(
  userId: string,
  result: { won: boolean; placement: number; kills: number; causeOfDeath: string | null; daysSurvived: number },
): Promise<{ ok: true; rewards: GamesRewards } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const tribute = await lockActive(tx, userId);
    if (!tribute || tribute.currentPhase !== "games" || !tribute.currentGamesId) return { ok: false as const, error: "These Games are already over." };
    const returningVictor = tribute.status === "victor";
    const [interview] = await tx
      .select({ popularity: interviews.startingPopularity })
      .from(interviews)
      .where(and(eq(interviews.tributeId, tribute.id), eq(interviews.gamesId, tribute.currentGamesId)));
    const [game] = await tx.select({ gamesNumber: games.gamesNumber }).from(games).where(eq(games.id, tribute.currentGamesId));
    await tx.insert(gamesResults).values({
      gamesId: tribute.currentGamesId,
      tributeId: tribute.id,
      placement: result.placement,
      kills: result.kills,
      causeOfDeath: result.causeOfDeath,
      daysSurvived: result.daysSurvived,
    });
    await tx.update(games).set({ status: "completed", endedAt: new Date() }).where(eq(games.id, tribute.currentGamesId));

    const awards = result.won ? victoryAwards({ kills: result.kills, daysSurvived: result.daysSurvived, popularity: interview?.popularity ?? null }) : { experience: 0, fame: 0 };
    await tx
      .update(tributes)
      .set({
        status: result.won ? "victor" : "fallen",
        currentPhase: "complete",
        fame: tribute.fame + awards.fame,
        gamesPlayed: tribute.gamesPlayed + 1,
        wins: tribute.wins + (result.won ? 1 : 0),
        totalKills: tribute.totalKills + result.kills,
        ...(result.won ? { mentorshipsLeft: mentorshipsAfterWin(tribute.mentorshipsLeft) } : {}),
      })
      .where(eq(tributes.id, tribute.id));

    const [profile] = await tx.select().from(profiles).where(eq(profiles.userId, userId)).for("update");
    if (result.won) {
      const total = profile.experience + awards.experience;
      await tx
        .update(profiles)
        .set({
          experience: total,
          level: levelFor(total),
          pendingAward: {
            kind: "victory",
            tributeId: tribute.id,
            tributeName: tribute.name,
            district: tribute.district,
            gamesNumber: game?.gamesNumber ?? 74,
            experience: awards.experience,
            fame: awards.fame,
            kills: result.kills,
          },
        })
        .where(eq(profiles.userId, userId));
      return { ok: true as const, rewards: { won: true, ...awards, accountReset: false, victorFell: false } };
    }
    if (returningVictor) return { ok: true as const, rewards: { won: false, experience: 0, fame: 0, accountReset: false, victorFell: true } };
    await tx.update(profiles).set({ experience: 0, level: 1 }).where(eq(profiles.userId, userId));
    return { ok: true as const, rewards: { won: false, experience: 0, fame: 0, accountReset: profile.experience > 0, victorFell: false } };
  });
}

export async function trainingScoreFor(tribute: ActiveTribute): Promise<number | null> {
  return tribute.currentGamesId ? savedTrainingScore(db, tribute.id, tribute.currentGamesId) : null;
}

export async function startingPopularityFor(tribute: ActiveTribute): Promise<number | null> {
  if (!tribute.currentGamesId) return null;
  const [row] = await db
    .select({ p: interviews.startingPopularity })
    .from(interviews)
    .where(and(eq(interviews.tributeId, tribute.id), eq(interviews.gamesId, tribute.currentGamesId)));
  return row?.p ?? null;
}
