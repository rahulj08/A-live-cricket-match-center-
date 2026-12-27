import { PredictionBucket } from "@prisma/client";
import { prisma } from "../lib/prisma";
import {
  buildLeaderboard,
  runsToBucket,
  scorePredictionBucket,
  type LeaderboardEntry,
  type PredictionBucket as BucketLabel,
} from "../lib/predictions";

type LeaderboardListener = (matchId: string, leaderboard: LeaderboardEntry[]) => void;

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

class PredictionsService {
  private listeners = new Set<LeaderboardListener>();

  onLeaderboardUpdate(listener: LeaderboardListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitLeaderboard(matchId: string, leaderboard: LeaderboardEntry[]): void {
    for (const listener of this.listeners) {
      listener(matchId, leaderboard);
    }
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const rows = await prisma.prediction.findMany({
      where: { matchId },
      select: {
        userId: true,
        bucket: true,
        actualBucket: true,
        status: true,
        points: true,
        scoredAt: true,
        createdAt: true,
        user: { select: { name: true } },
      },
    });

    return buildLeaderboard(
      rows.map((r) => ({
        userId: r.userId,
        userName: r.user.name,
        points: r.points,
        isExact: r.status === "SCORED" && r.actualBucket !== null && r.actualBucket === r.bucket,
        scoredAt: r.scoredAt,
        createdAt: r.createdAt,
      }))
    );
  }

  async scoreCompletedOver(
    matchId: string,
    innings: number,
    overNumber: number
  ): Promise<LeaderboardEntry[] | null> {
    const result = await prisma.$transaction(async (tx) => {
      const legalCount = await tx.ball.count({
        where: { matchId, innings, overNumber, legal: true },
      });

      if (legalCount < 6) {
        return { scoredCount: 0 };
      }

      const overBalls = await tx.ball.findMany({
        where: { matchId, innings, overNumber },
        select: { totalRuns: true },
      });
      const actualRuns = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
      const actualBucketLabel = runsToBucket(actualRuns);
      const actualBucket = BUCKET_TO_PRISMA[actualBucketLabel];

      const pendingPredictions = await tx.prediction.findMany({
        where: {
          matchId,
          innings,
          overNumber,
          scoredAt: null,
        },
        select: { id: true, bucket: true },
      });

      if (pendingPredictions.length === 0) {
        return { scoredCount: 0 };
      }

      const now = new Date();
      let scoredCount = 0;

      for (const pred of pendingPredictions) {
        const predBucketLabel = PRISMA_TO_BUCKET[pred.bucket];
        const outcome = scorePredictionBucket(predBucketLabel, actualRuns);
        const updated = await tx.prediction.updateMany({
          where: { id: pred.id, scoredAt: null },
          data: {
            points: outcome.points,
            actualBucket,
            status: "SCORED",
            scoredAt: now,
          },
        });
        scoredCount += updated.count;
      }

      return { scoredCount };
    });

    if (result.scoredCount === 0) {
      return null;
    }

    const leaderboard = await this.getLeaderboard(matchId);
    this.emitLeaderboard(matchId, leaderboard);
    return leaderboard;
  }
}

export const predictionsService = new PredictionsService();