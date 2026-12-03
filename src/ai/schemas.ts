import { z } from "zod";
import { MAX_TRAITS, TRAIT_IDS } from "@/content/traits";

const score = z.number().min(0).max(10);

export const backstoryTraitsSchema = z.object({
  traitIds: z.array(z.enum(TRAIT_IDS)).max(MAX_TRAITS),
  claimsCanonCharacter: z.boolean(),
});

export const interviewQuestionSchema = z.object({
  question: z.string().min(1).max(400),
});

export const fanCommentSchema = z.object({
  name: z.string().min(1).max(40),
  text: z.string().min(1).max(200),
});

export const interviewAngles = ["underdog", "charmer", "fierce", "mysterious", "tragic", "rebel"] as const;

export const interviewScoreSchema = z.object({
  scores: z.object({
    charm: score,
    authenticity: score,
    humor: score,
    memorability: score,
    consistency: score,
  }),
  crowdReaction: z.string().min(1).max(200),
  fanComments: z.array(fanCommentSchema).min(4).max(6),
  angle: z.enum(interviewAngles),
});

export const feedHighlightSchema = z.object({
  fanComments: z.array(fanCommentSchema).min(1).max(3),
});

export const recapSchema = z.object({
  recap: z.string().min(1).max(1500),
});

export const fanMailSchema = z.object({
  letters: z
    .array(z.object({ from: z.string().min(1).max(60), body: z.string().min(1).max(1200) }))
    .min(1)
    .max(5),
});

export type BackstoryTraits = z.infer<typeof backstoryTraitsSchema>;
export type InterviewQuestion = z.infer<typeof interviewQuestionSchema>;
export type InterviewScore = z.infer<typeof interviewScoreSchema>;
export type FeedHighlight = z.infer<typeof feedHighlightSchema>;
export type Recap = z.infer<typeof recapSchema>;
export type FanMail = z.infer<typeof fanMailSchema>;
export type InterviewAngle = (typeof interviewAngles)[number];
