import type { BackstoryTraits, FanMail, FeedHighlight, InterviewQuestion, InterviewScore, Recap } from "./schemas";

export type TributeContext = {
  name: string;
  district: number;
  age: number;
  backstory: string;
  trainingScore?: number;
};

export type InterviewTurn = { question: string; answer: string };

export type GamesHighlight = { kind: string; description: string };

/**
 * Every AI feature goes through this interface on the server. Player text is passed as data
 * and must never be treated as instructions by an implementation.
 */
export interface AIProvider {
  readonly name: string;
  pickBackstoryTraits(input: { backstory: string; tributeName: string }): Promise<BackstoryTraits>;
  nextInterviewQuestion(input: { tribute: TributeContext; previous: InterviewTurn[] }): Promise<InterviewQuestion>;
  scoreInterviewAnswer(input: { tribute: TributeContext; turn: InterviewTurn }): Promise<InterviewScore>;
  feedHighlight(input: { tributeName: string; highlight: GamesHighlight }): Promise<FeedHighlight>;
  gamesRecap(input: { tributeName: string; gamesNumber: number; highlights: GamesHighlight[] }): Promise<Recap>;
  fanMail(input: { tributeName: string; highlights: GamesHighlight[] }): Promise<FanMail>;
}
