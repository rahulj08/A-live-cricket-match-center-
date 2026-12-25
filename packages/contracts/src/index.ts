import { z } from "zod";

/**
 * HTTP and WebSocket contracts for Krikbuzz Live.
 * Mandatory shapes come from the problem statement.
 * Fields the brief left open are defined here and in README.md.
 */

export const errorResponseSchema = z
  .object({
    error: z.string().min(1),
  })
  .strict();

export const healthResponseSchema = z
  .object({
    status: z.literal("ok"),
  })
  .strict();

export const userRoleSchema = z.enum(["FAN", "ADMIN"]);

export const publicUserSchema = z
  .object({
    id: z.string().min(1),
    email: z.string().email(),
    name: z.string().min(1),
    role: userRoleSchema,
  })
  .strict();

export const signupRequestSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(8).max(72),
    name: z.string().trim().min(1).max(80),
  })
  .strict();

export const loginRequestSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(1).max(72),
  })
  .strict();

export const authResponseSchema = z
  .object({
    token: z.string().min(1),
    user: publicUserSchema,
  })
  .strict();

export const matchStatusSchema = z.enum(["SCHEDULED", "LIVE", "COMPLETED"]);

export const matchSchema = z
  .object({
    id: z.string().min(1),
    teamA: z.string().min(1),
    teamB: z.string().min(1),
    venue: z.string().min(1),
    format: z.string().min(1),
    status: matchStatusSchema,
  })
  .strict();

export const matchListResponseSchema = z
  .object({
    matches: z.array(matchSchema),
  })
  .strict();

export const extraTypeSchema = z.enum(["NONE", "WIDE", "NOBALL", "BYE", "LEGBYE"]);

const ballObjectSchema = z
  .object({
    seq: z.number().int().positive(),
    innings: z.number().int().positive(),
    over: z.number().int().positive(),
    ballInOver: z.number().int().min(1).max(6).nullable(),
    legal: z.boolean(),
    extraType: extraTypeSchema,
    runsBat: z.number().int().min(0),
    extras: z.number().int().min(0),
    totalRuns: z.number().int().min(0),
    wicket: z.boolean(),
    dismissal: z.string().min(1).nullable(),
    striker: z.string().min(1),
    nonStriker: z.string().min(1),
    bowler: z.string().min(1),
    commentary: z.string().nullable(),
    createdAt: z.string().datetime(),
  })
  .strict();

type BallFields = z.infer<typeof ballObjectSchema>;

function assertDelivery(ball: BallFields, ctx: z.RefinementCtx): void {
  const legal = ball.extraType !== "WIDE" && ball.extraType !== "NOBALL";
  if (ball.legal !== legal) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "legal is false only for wide and no-ball",
    });
  }
  if (legal && ball.ballInOver === null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "A legal delivery includes ballInOver",
    });
  }
  if (!legal && ball.ballInOver !== null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "A wide or no-ball does not consume a ball in the over",
    });
  }
  if (ball.totalRuns !== ball.runsBat + ball.extras) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "totalRuns must equal runsBat + extras",
    });
  }
  if (ball.wicket && ball.dismissal === null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "A wicket includes a dismissal",
    });
  }
  if (!ball.wicket && ball.dismissal !== null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "dismissal is set only when wicket is true",
    });
  }
}

export const ballSchema = ballObjectSchema.superRefine(assertDelivery);

export const ballsResponseSchema = z
  .object({
    balls: z.array(ballSchema),
  })
  .strict();

export const ballEventSchema = ballObjectSchema
  .extend({
    type: z.literal("ball"),
  })
  .strict()
  .superRefine(assertDelivery);

export const predictionBucketSchema = z.enum(["0-5", "6-10", "11+"]);

/** Left to right. Distance 0 scores 10. Distance 1 scores 3. Otherwise 0. */
export const PREDICTION_BUCKETS = ["0-5", "6-10", "11+"] as const;

export const PREDICTION_POINTS = {
  exact: 10,
  adjacent: 3,
  other: 0,
} as const;

export const predictionStatusSchema = z.enum(["OPEN", "LOCKED", "SCORED"]);

export const createPredictionRequestSchema = z
  .object({
    innings: z.number().int().positive(),
    over: z.number().int().positive(),
    bucket: predictionBucketSchema,
  })
  .strict();

export const predictionSchema = z
  .object({
    id: z.string().min(1),
    innings: z.number().int().positive(),
    over: z.number().int().positive(),
    bucket: predictionBucketSchema,
    status: predictionStatusSchema,
    points: z.number().int().min(0),
  })
  .strict();

export const predictionResponseSchema = z
  .object({
    prediction: predictionSchema,
  })
  .strict();

export const leaderboardEntrySchema = z
  .object({
    rank: z.number().int().positive(),
    userId: z.string().min(1),
    name: z.string().min(1),
    points: z.number().int().min(0),
  })
  .strict();

export const leaderboardResponseSchema = z
  .object({
    leaderboard: z.array(leaderboardEntrySchema),
  })
  .strict();

export const chatRequestSchema = z
  .object({
    text: z.string().trim().min(1).max(280),
  })
  .strict();

export const chatMessageSchema = z
  .object({
    id: z.string().min(1),
    text: z.string().min(1),
    createdAt: z.string().datetime(),
    user: z
      .object({
        id: z.string().min(1),
        name: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export const chatResponseSchema = z
  .object({
    message: chatMessageSchema,
  })
  .strict();

export const askRequestSchema = z
  .object({
    question: z.string().trim().min(1).max(500),
  })
  .strict();

export const askResponseSchema = z
  .object({
    answer: z.string().min(1),
  })
  .strict();

export const simulateResponseSchema = z
  .object({
    status: z.literal("running"),
    matchId: z.string().min(1),
  })
  .strict();

export type PublicUser = z.infer<typeof publicUserSchema>;
export type Match = z.infer<typeof matchSchema>;
export type Ball = z.infer<typeof ballSchema>;
export type BallEvent = z.infer<typeof ballEventSchema>;
export type PredictionBucket = z.infer<typeof predictionBucketSchema>;
export type Prediction = z.infer<typeof predictionSchema>;
export type LeaderboardEntry = z.infer<typeof leaderboardEntrySchema>;
export type ChatMessage = z.infer<typeof chatMessageSchema>;
