export const PREDICTION_BUCKETS = ["0-5", "6-10", "11+"] as const;
export type PredictionBucket = (typeof PREDICTION_BUCKETS)[number];

export interface ScoredPredictionResult {
  points: number;
  isExact: boolean;
}

export interface PredictionRowForLeaderboard {
  userId: string;
  userName: string;
  points: number | null;
  isExact: boolean | null;
  scoredAt: Date | string | null;
  createdAt: Date | string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  userName: string;
  totalPoints: number;
  correctPredictions: number;
  totalPredictions: number;
}

function toTimestamp(value: Date | string): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

export function runsToBucket(totalRuns: number): PredictionBucket {
  if (totalRuns <= 5) {
    return "0-5";
  }
  if (totalRuns <= 10) {
    return "6-10";
  }
  return "11+";
}

export function scorePredictionBucket(
  predictedBucket: PredictionBucket,
  actualRuns: number
): ScoredPredictionResult {
  const actualBucket = runsToBucket(actualRuns);
  const predictedIdx = PREDICTION_BUCKETS.indexOf(predictedBucket);
  const actualIdx = PREDICTION_BUCKETS.indexOf(actualBucket);
  const distance = Math.abs(predictedIdx - actualIdx);

  if (distance === 0) {
    return { points: 10, isExact: true };
  }
  if (distance === 1) {
    return { points: 3, isExact: false };
  }
  return { points: 0, isExact: false };
}

export function buildLeaderboard(rows: readonly PredictionRowForLeaderboard[]): LeaderboardEntry[] {
  const byUser = new Map<
    string,
    {
      userId: string;
      userName: string;
      totalPoints: number;
      correctPredictions: number;
      totalPredictions: number;
      earliestCreatedAt: number;
    }
  >();

  for (const row of rows) {
    const createdAtMs = toTimestamp(row.createdAt);
    const existing = byUser.get(row.userId) ?? {
      userId: row.userId,
      userName: row.userName,
      totalPoints: 0,
      correctPredictions: 0,
      totalPredictions: 0,
      earliestCreatedAt: createdAtMs,
    };

    existing.totalPredictions += 1;
    existing.earliestCreatedAt = Math.min(existing.earliestCreatedAt, createdAtMs);

    if (row.scoredAt !== null) {
      existing.totalPoints += row.points ?? 0;
      if (row.isExact) {
        existing.correctPredictions += 1;
      }
    }

    byUser.set(row.userId, existing);
  }

  const sorted = [...byUser.values()].sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) {
      return b.totalPoints - a.totalPoints;
    }
    if (b.correctPredictions !== a.correctPredictions) {
      return b.correctPredictions - a.correctPredictions;
    }
    if (a.earliestCreatedAt !== b.earliestCreatedAt) {
      return a.earliestCreatedAt - b.earliestCreatedAt;
    }
    return a.userId.localeCompare(b.userId);
  });

  return sorted.map((entry, index) => ({
    rank: index + 1,
    userId: entry.userId,
    userName: entry.userName,
    totalPoints: entry.totalPoints,
    correctPredictions: entry.correctPredictions,
    totalPredictions: entry.totalPredictions,
  }));
}