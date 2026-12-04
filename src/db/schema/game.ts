import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Appearance } from "@/content/appearance";
import { users } from "./auth";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const tributeStatus = pgEnum("tribute_status", ["in_progress", "fallen", "victor"]);

export const tributePhase = pgEnum("tribute_phase", [
  "district",
  "reaping",
  "train",
  "creation",
  "backstory",
  "training",
  "private_session",
  "interview",
  "games",
  "complete",
]);

export const gamesStatus = pgEnum("games_status", ["pending", "in_progress", "completed", "abandoned"]);

export const interviewAngle = pgEnum("interview_angle", [
  "underdog",
  "charmer",
  "fierce",
  "mysterious",
  "tragic",
  "rebel",
]);

export const mentorshipOutcome = pgEnum("mentorship_outcome", ["pending", "won", "lost"]);

export type TributeAppearance = Partial<Appearance>;

export type PendingAward = {
  kind: "victory" | "mentor";
  tributeId: string;
  tributeName: string;
  district: number;
  gamesNumber: number;
  experience: number;
  fame: number;
  kills?: number;
  menteeName?: string;
  menteePlacement?: number;
};

export const profiles = pgTable(
  "profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    level: integer("level").notNull().default(1),
    experience: integer("experience").notNull().default(0),
    fame: integer("fame").notNull().default(0),
    unlockedDistricts: integer("unlocked_districts")
      .array()
      .notNull()
      .default(sql`'{10,11,12}'::integer[]`),
    unlockedCosmetics: jsonb("unlocked_cosmetics").$type<string[]>().notNull().default([]),
    /** The most recent award not yet shown (Victor's Village cutscene and count-up, or a mentoring result). */
    pendingAward: jsonb("pending_award").$type<PendingAward | null>(),
    ...timestamps,
  },
  (t) => [
    check("profiles_level_check", sql`${t.level} >= 1`),
    check("profiles_experience_check", sql`${t.experience} >= 0`),
  ],
);

export const tributes = pgTable(
  "tributes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    district: integer("district").notNull(),
    age: integer("age").notNull(),
    gender: text("gender").notNull(),
    appearance: jsonb("appearance").$type<TributeAppearance>().notNull().default({}),
    backstory: text("backstory").notNull().default(""),
    traits: jsonb("traits").$type<string[]>().notNull().default([]),
    skills: jsonb("skills").$type<Record<string, number>>().notNull().default({}),
    status: tributeStatus("status").notNull().default("in_progress"),
    currentPhase: tributePhase("current_phase").notNull().default("district"),
    /** Seed for this tribute's server-side rolls (district, starting skills). */
    creationSeed: integer("creation_seed").notNull().default(0),
    /**
     * The Games this tribute is currently preparing for or fighting in. Victors can re-enter
     * later Games, so a tribute has many Games over time; this points at the active one.
     */
    currentGamesId: uuid("current_games_id").references((): AnyPgColumn => games.id, {
      onDelete: "set null",
    }),
    /** Fame belongs to each tribute and grows with it over its Games. */
    fame: integer("fame").notNull().default(0),
    gamesPlayed: integer("games_played").notNull().default(0),
    wins: integer("wins").notNull().default(0),
    totalKills: integer("total_kills").notNull().default(0),
    /** Mentorships this victor has given since their last win; each one halves the next payout. */
    mentorshipsSinceWin: integer("mentorships_since_win").notNull().default(0),
    /** Experience paid for this tribute's district, refunded if the tribute is discarded before the Reaping. */
    purchaseCost: integer("purchase_cost").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("tributes_user_id_idx").on(t.userId),
    uniqueIndex("tributes_one_in_progress_per_user").on(t.userId).where(sql`${t.status} = 'in_progress'`),
    check("tributes_district_check", sql`${t.district} between 1 and 12`),
    check("tributes_age_check", sql`${t.age} between 12 and 18`),
  ],
);

export const games = pgTable(
  "games",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gamesNumber: integer("games_number").notNull(),
    arenaId: text("arena_id").notNull(),
    seed: integer("seed").notNull(),
    status: gamesStatus("status").notNull().default("pending"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("games_number_check", sql`${t.gamesNumber} >= 1`)],
);

export const gamesResults = pgTable(
  "games_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gamesId: uuid("games_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    /** Set for player tributes; null for computer-controlled tributes, which use npcData. */
    tributeId: uuid("tribute_id").references(() => tributes.id, { onDelete: "set null" }),
    npcData: jsonb("npc_data").$type<Record<string, unknown>>(),
    placement: integer("placement").notNull(),
    kills: integer("kills").notNull().default(0),
    causeOfDeath: text("cause_of_death"),
    daysSurvived: integer("days_survived").notNull().default(0),
  },
  (t) => [
    index("games_results_games_id_idx").on(t.gamesId),
    index("games_results_tribute_id_idx").on(t.tributeId),
    unique("games_results_games_tribute_unique").on(t.gamesId, t.tributeId),
    check("games_results_placement_check", sql`${t.placement} >= 1`),
  ],
);

export type InterviewScores = {
  charm: number;
  authenticity: number;
  humor: number;
  memorability: number;
  consistency: number;
};

// Interviews and training are per (tribute, Games): a victor who re-enters trains and is
// interviewed again. The games row is created (status "pending") when a run starts.
export const interviews = pgTable(
  "interviews",
  {
  id: uuid("id").primaryKey().defaultRandom(),
  tributeId: uuid("tribute_id")
    .notNull()
    .references(() => tributes.id, { onDelete: "cascade" }),
  gamesId: uuid("games_id")
    .notNull()
    .references(() => games.id, { onDelete: "cascade" }),
  questions: jsonb("questions").$type<string[]>().notNull().default([]),
  answers: jsonb("answers").$type<string[]>().notNull().default([]),
  aiScores: jsonb("ai_scores").$type<InterviewScores[]>().notNull().default([]),
  crowdReactions: jsonb("crowd_reactions")
    .$type<{ reaction: string; fanComments: { name: string; text: string }[]; angle?: string }[]>()
    .notNull()
    .default([]),
  angle: interviewAngle("angle"),
  startingPopularity: integer("starting_popularity"),
  ...timestamps,
  },
  (t) => [unique("interviews_tribute_games_unique").on(t.tributeId, t.gamesId)],
);

export const training = pgTable(
  "training",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tributeId: uuid("tribute_id")
      .notNull()
      .references(() => tributes.id, { onDelete: "cascade" }),
    gamesId: uuid("games_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    hoursPerSkill: jsonb("hours_per_skill").$type<Record<string, number>>().notNull().default({}),
    privateSessionChoices: jsonb("private_session_choices")
      .$type<{ skills: string[]; boldMove: boolean }>()
      .notNull()
      .default({ skills: [], boldMove: false }),
    trainingScore: integer("training_score"),
    /** Roster ids of tributes the player has watched train. */
    scouted: jsonb("scouted").$type<string[]>().notNull().default([]),
    alliances: jsonb("alliances")
      .$type<{ allies: string[]; declined: string[]; proposed: string[] }>()
      .notNull()
      .default({ allies: [], declined: [], proposed: [] }),
    ...timestamps,
  },
  (t) => [
    unique("training_tribute_games_unique").on(t.tributeId, t.gamesId),
    check("training_score_check", sql`${t.trainingScore} is null or ${t.trainingScore} between 1 and 12`),
  ],
);

export const villages = pgTable("villages", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  upgrades: jsonb("upgrades").$type<Record<string, number>>().notNull().default({}),
  fanMail: jsonb("fan_mail")
    .$type<{ from: string; body: string; receivedAt: string }[]>()
    .notNull()
    .default([]),
  ...timestamps,
});

export const mentorships = pgTable(
  "mentorships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    mentorTributeId: uuid("mentor_tribute_id")
      .notNull()
      .references(() => tributes.id, { onDelete: "cascade" }),
    gamesId: uuid("games_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    /** A player's tribute (multiplayer later) or null when the mentee is computer-controlled. */
    menteeTributeId: uuid("mentee_tribute_id").references(() => tributes.id, { onDelete: "set null" }),
    menteeNpcData: jsonb("mentee_npc_data").$type<Record<string, unknown>>(),
    outcome: mentorshipOutcome("outcome").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mentorships_mentor_idx").on(t.mentorTributeId)],
);

export const aiUsage = pgTable(
  "ai_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    callCount: integer("call_count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);
