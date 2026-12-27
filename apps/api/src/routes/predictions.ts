import { Router } from "express";
import { PredictionBucket } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../middleware/auth";
import { PREDICTION_BUCKETS, type PredictionBucket as BucketLabel } from "../lib/predictions";
import { predictionsService } from "../services/predictions";

export const predictionsRouter = Router({ mergeParams: true });

const createPredictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(4),
  over: z.coerce.number().int().min(1).max(50),
  bucket: z.enum(PREDICTION_BUCKETS),
});

const BUCKET_TO_PRISMA: Record<BucketLabel, PredictionBucket> = {
  "0-5": PredictionBucket.RUNS_0_5,
  "6-10": PredictionBucket.RUNS_6_10,
  "11+": PredictionBucket.RUNS_11_PLUS,
};

const PRISMA_TO_BUCKET: Record<PredictionBucket, BucketLabel> = {
  [PredictionBucket.RUNS_0_5]: "0-5",
  [PredictionBucket.RUNS_6_10]: "6-10",
  [PredictionBucket.RUNS_11_PLUS]: "11+",
};

predictionsRouter.post(
  "/:id/predictions",
  requireAuth,
  async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const parsed = createPredictionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid prediction payload", details: parsed.error.flatten() });
        return;
      }

      const authUser = (req as typeof req & { user?: { id?: string } }).user;
      if (!authUser?.id) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      const { innings, over: overNumber, bucket } = parsed.data;
      const prismaBucket = BUCKET_TO_PRISMA[bucket];
      const userId = authUser.id;

      const created = await prisma.$transaction(async (tx) => {
        const match = await tx.match.findUnique({
          where: { id: matchId },
          select: { id: true },
        });
        if (!match) {
          return { kind: "not_found" as const };
        }

        const latestBall = await tx.ball.findFirst({
          where: { matchId },
          orderBy: { seq: "desc" },
          select: { innings: true, overNumber: true },
        });

        const overLegalBalls = await tx.ball.count({
          where: { matchId, innings, overNumber, legal: true },
        });

        if (overLegalBalls >= 6) {
          return { kind: "locked" as const, reason: "Over is already completed" };
        }

        const overAnyBalls = await tx.ball.count({
          where: { matchId, innings, overNumber },
        });

        if (overAnyBalls > 0) {
          return { kind: "locked" as const, reason: "Over has already begun" };
        }

        if (latestBall && latestBall.innings === innings && overNumber < latestBall.overNumber) {
          return { kind: "locked" as const, reason: "Cannot predict past overs" };
        }

        const prediction = await tx.prediction.create({
          data: {
            matchId,
            userId,
            innings,
            overNumber,
            bucket: prismaBucket,
          },
        });

        return { kind: "created" as const, prediction };
      });

      if (created.kind === "not_found") {
        res.status(404).json({ error: "Match not found" });
        return;
      }
      if (created.kind === "locked") {
        res.status(409).json({ error: created.reason });
        return;
      }

      res.status(201).json({
        prediction: {
          ...created.prediction,
          bucket: PRISMA_TO_BUCKET[created.prediction.bucket] ?? created.prediction.bucket,
        },
      });
    } catch (error: unknown) {
      const code = (error as { code?: string }).code;
      if (code === "P2002") {
        res.status(409).json({ error: "Duplicate prediction for this match, innings, and over" });
        return;
      }
      next(error);
    }
  }
);

predictionsRouter.get("/:id/leaderboard", async (req, res, next) => {
  try {
    const matchId = String(req.params.id);
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      res.status(404).json({ error: "Match not found" });
      return;
    }

    const leaderboard = await predictionsService.getLeaderboard(matchId);
    res.json({ matchId, leaderboard });
  } catch (error) {
    next(error);
  }
});